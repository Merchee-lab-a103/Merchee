import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { betterAuth } from "better-auth";
import { testUtils } from "better-auth/plugins";
import sharp from "sharp";

if (!process.versions.bun) {
  const { registerHooks } = await import("node:module");
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith("@/")) {
        const source = new URL(
          `../src/${specifier.slice(2)}.ts`,
          import.meta.url,
        );
        return nextResolve(source.href, context);
      }
      return nextResolve(specifier, context);
    },
  });
}

const { auth } = await import("../src/lib/auth.ts");
const { prisma } = await import("../src/lib/prisma.ts");

const base = new URL(process.env.MERCHEE_TEST_URL ?? "http://localhost:3000")
  .origin;
const fixtureOnly = process.argv.includes("--fixture");
const proofDirectory = process.env.MERCHEE_PAYMENT_PROOF_DIR;
const localHosts = ["localhost", "127.0.0.1", "[::1]"];
assert(
  process.env.NODE_ENV !== "production" &&
    localHosts.includes(new URL(process.env.DATABASE_URL).hostname) &&
    localHosts.includes(new URL(base).hostname),
  "This test requires a local development database.",
);

const tag = randomUUID().slice(0, 8);
const ids = {
  owner: `m1-pic-${tag}`,
  outsider: `m1-other-pic-${tag}`,
  api: `m1-api-${tag}`,
  browser: `m1-web-${tag}`,
};
const organizationId = `m1-org-${tag}`;
const trackingVendorId = `m3-vendor-${tag}`;
const recapVendorId = `recap-vendor-${tag}`;
const poIds = [];
const proofOrderIds = new Set();
const workflowAssetIds = new Set();

async function makePo(mode) {
  const po = await prisma.preOrder.create({
    data: {
      title: "Merch Staff COMPFEST 18",
      picId: ids.owner,
      organizationId,
      publicSlug: `buyer-m1-${mode}-${tag}`,
      status:
        mode === "closed" ? "CLOSED" : mode === "draft" ? "DRAFT" : "OPEN",
      publishedAt: mode === "draft" ? null : new Date(),
      closedAt: mode === "closed" ? new Date() : null,
      orderDeadline: new Date(
        Date.now() + (mode === "expired" ? -1 : 8) * 86_400_000,
      ),
      sizeChangeDeadline: new Date(Date.now() + 86_400_000),
      subsections:
        mode === "no-bidang" || mode === "draft"
          ? undefined
          : {
              create: {
                name: "Kreatif",
                hrName: "HR Fixture",
                hrWhatsapp: "628000000000",
              },
            },
      paymentMethods: {
        create: {
          providerCode: "BCA",
          accountNumber: "0000000000",
          accountName: "Fixture",
        },
      },
    },
    include: { subsections: true },
  });
  poIds.push(po.id);
  return po;
}

async function seed() {
  await prisma.user.createMany({
    data: [
      {
        id: ids.owner,
        name: "PIC Fixture",
        email: `${ids.owner}@example.invalid`,
        roles: ["PIC"],
      },
      ...(!fixtureOnly
        ? [
            {
              id: ids.outsider,
              name: "PIC lain",
              email: `${ids.outsider}@example.invalid`,
              roles: ["PIC"],
            },
            {
              id: ids.api,
              name: "Pembeli API",
              email: `${ids.api}@example.invalid`,
            },
            {
              id: ids.browser,
              name: "Raka Pratama",
              email: `${ids.browser}@example.invalid`,
            },
          ]
        : []),
    ],
  });
  await prisma.organization.create({
    data: { id: organizationId, ownerId: ids.owner, name: "COMPFEST 18" },
  });
  const open = await makePo("open");
  const closed = await makePo("closed");
  await prisma.paymentMethod.create({
    data: {
      poId: open.id,
      providerCode: "GOPAY",
      accountNumber: "081234567890",
      accountName: "Fixture GoPay",
    },
  });

  const shirt = await prisma.product.create({
    data: {
      poId: open.id,
      name: "Kaos",
      price: 85_000,
      designFileUrl: "https://example.invalid/private-fixture",
      variants: {
        create: [
          { typeName: "Ukuran", options: ["S", "M", "L", "XL", "XXL"] },
          { typeName: "Lengan", options: ["Pendek", "Panjang"] },
        ],
      },
    },
  });
  const lanyard = await prisma.product.create({
    data: { poId: open.id, name: "Lanyard", price: 20_000 },
  });
  const sticker = await prisma.product.create({
    data: { poId: open.id, name: "Sticker set", price: 15_000 },
  });
  const tumbler = await prisma.product.create({
    data: {
      poId: open.id,
      name: "Tumbler",
      price: 65_000,
      variants: { create: { typeName: "Warna", options: ["Biru", "Putih"] } },
    },
  });
  const pkg = await prisma.package.create({
    data: {
      poId: open.id,
      name: "Paket Staff",
      packagePrice: 110_000,
      items: {
        create: [shirt, lanyard, sticker].map(({ id }) => ({ productId: id })),
      },
    },
    include: { items: true },
  });
  return { open, closed, shirt, tumbler, pkg };
}

function apiPath(po) {
  return `/api/public/pos/${po.publicSlug}`;
}

async function api(path, session, body, method = "POST") {
  const headers = new Headers(session?.headers);
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    headers.set("Origin", base);
  }
  const response = await fetch(base + path, {
    redirect: "manual",
    headers,
    ...(body === undefined ? {} : { method, body: JSON.stringify(body) }),
  });
  return { status: response.status, json: await response.json() };
}

async function verifyPoCompletion(open, owner, outsider, buyer, pendingBuyer) {
  const po = await makePo("complete");
  const draft = await makePo("complete-draft");
  await prisma.preOrder.update({
    where: { id: draft.id },
    data: { status: "DRAFT", publishedAt: null },
  });
  await prisma.preOrder.update({
    where: { id: po.id },
    data: {
      status: "CLOSED",
      publishedAt: new Date(Date.now() - 3 * 86_400_000 - 60_000),
    },
  });
  const path = `/api/pos/${po.id}`;
  const complete = (session, body = {}) =>
    api(`${path}/complete`, session, body);
  const [shirt, pin] = await Promise.all(
    ["Kaos", "Pin"].map((name) =>
      prisma.product.create({
        data: { poId: po.id, name, price: 100_000 },
      }),
    ),
  );
  const pack = await prisma.package.create({
    data: { poId: po.id, name: "Paket diskon", packagePrice: 140_000 },
  });
  await prisma.order.create({
    data: {
      poId: po.id,
      buyerId: ids.api,
      fullName: "Pembeli",
      status: "PICKED_UP",
      totalAmount: 240_000,
      items: {
        create: [
          {
            productId: shirt.id,
            packageId: pack.id,
            quantity: 1,
            unitPriceSnapshot: 100_000,
            selectedOptions: {},
          },
          {
            productId: pin.id,
            packageId: pack.id,
            quantity: 1,
            unitPriceSnapshot: 100_000,
            selectedOptions: {},
          },
          {
            productId: pin.id,
            quantity: 1,
            unitPriceSnapshot: 100_000,
            selectedOptions: {},
          },
        ],
      },
    },
  });
  const pending = await prisma.order.create({
    data: {
      poId: po.id,
      buyerId: ids.browser,
      fullName: "Belum diverifikasi",
      status: "PENDING_VERIFICATION",
      totalAmount: 100_000,
      items: {
        create: {
          productId: shirt.id,
          quantity: 1,
          unitPriceSnapshot: 100_000,
          selectedOptions: {},
        },
      },
    },
  });
  const vendorPath = (product) => `${path}/products/${product.id}/vendor`;
  const vendor = {
    vendorName: "Konveksi",
    vendorSource: "Konveksi",
    costPerPiece: 30_000,
    sampleStatus: "WAITING",
  };
  const saveVendor = (product, session, body = vendor) =>
    api(vendorPath(product), session, body, "PUT");
  const financePath = `${path}/finance`;
  assert.equal((await complete(null)).status, 401);
  assert.equal((await complete(buyer)).status, 403);
  assert.equal((await complete(outsider)).status, 403);
  assert.equal((await api("/api/pos/missing/complete", owner, {})).status, 404);
  for (const other of [open, draft])
    assert.equal(
      (await api(`/api/pos/${other.id}/complete`, owner, {})).status,
      409,
    );
  assert.equal((await api(financePath, outsider)).status, 403);
  assert.equal(
    (await complete(owner, { confirmOutstandingPayments: "yes" })).status,
    400,
  );
  // Pembagian belum selesai: PO staff baru bisa diselesaikan di tahap Keuangan.
  assert.equal(
    (await complete(owner)).json.error.code,
    "DISTRIBUTION_INCOMPLETE",
  );
  await prisma.preOrder.update({
    where: { id: po.id },
    data: { currentStep: 6 },
  });
  assert.equal((await complete(owner)).json.error.code, "PO_COSTS_MISSING");
  assert.equal((await api(financePath, owner)).json.data.netProfit, null);
  assert.equal((await saveVendor(shirt, outsider)).status, 403);
  assert.equal(
    (await saveVendor(shirt, owner, { ...vendor, costPerPiece: 0 })).status,
    400,
  );
  assert.equal((await saveVendor(shirt, owner)).status, 200);
  assert.equal((await saveVendor(pin, owner)).status, 200);
  assert.equal(
    (await saveVendor(pin, owner, { ...vendor, costPerPiece: 40_000 })).status,
    409,
  );
  const draftProduct = await prisma.product.create({
    data: { poId: draft.id, name: "Draf", price: 100_000 },
  });
  const draftVendorPath = `/api/pos/${draft.id}/products/${draftProduct.id}/vendor`;
  assert.equal((await api(draftVendorPath, owner, vendor, "PUT")).status, 200);
  assert.equal(
    (await prisma.product.findUnique({ where: { id: draftProduct.id } }))
      .costPerPiece,
    vendor.costPerPiece,
  );
  assert.equal(
    (await api(vendorPath(draftProduct), owner, vendor, "PUT")).status,
    404,
  );
  assert.deepEqual(
    (await complete(owner)).json.error.outstandingPayments.missingVendors,
    ["Konveksi"],
  );
  await prisma.vendorOrder.create({
    data: {
      poId: po.id,
      vendorName: "Konveksi",
      totalCost: 125_000,
      paymentStatus: "DP_PAID",
    },
  });
  const preview = (await api(financePath, owner)).json.data;
  assert.equal(preview.totalCashIn, 240_000);
  assert.equal(preview.totalCashOut, 120_000);
  assert.equal(
    preview.cashInDetails.find(({ itemName }) => itemName === "Paket diskon")
      .total,
    140_000,
  );
  assert.equal(preview.cashOutDetails[0].status, "DP_PAID");
  const warning = await complete(owner);
  assert.equal(warning.status, 409);
  assert.equal(warning.json.error.code, "COMPLETION_CONFIRMATION_REQUIRED");
  assert.equal(
    warning.json.error.outstandingPayments.buyers.pendingVerification,
    1,
  );
  assert.equal(warning.json.error.outstandingPayments.vendors.length, 1);
  assert.equal(
    (await prisma.preOrder.findUnique({ where: { id: po.id } })).completedAt,
    null,
  );

  const verifyPath = `${path}/orders/${pending.id}/verify`;
  const confirm = { confirmOutstandingPayments: true };
  const [first, second, verify] = await Promise.all([
    complete(owner, confirm),
    complete(owner, confirm),
    api(verifyPath, owner, { action: "APPROVE" }, "PATCH"),
  ]);
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(second.status, 200);
  assert.deepEqual(first.json, second.json);
  assert.ok([200, 409].includes(verify.status));
  const { summary, completedAt } = first.json.data;
  assert.deepEqual(summary, {
    netProfit: verify.status === 200 ? 220_000 : 120_000,
    totalOrders: 2,
    totalSubsections: 1,
    durationDays: 3,
  });
  assert.deepEqual((await complete(owner)).json, first.json);
  const detail = (await api(path, owner)).json.data;
  assert.equal(detail.status, "COMPLETED");
  assert.equal(detail.completedAt, completedAt);
  assert.equal(detail.currentStep, 6);
  assert.equal(
    (await api(financePath, owner)).json.data.netProfit,
    summary.netProfit,
  );
  assert.equal(
    (await api(verifyPath, owner, { action: "APPROVE" }, "PATCH")).json.error
      .code,
    "PO_COMPLETED",
  );
  assert.equal(
    (await api(`/api/orders/${pending.id}/payment-proof`, pendingBuyer, {}))
      .json.error.code,
    "PO_COMPLETED",
  );
  assert.equal((await saveVendor(pin, owner)).json.error.code, "PO_COMPLETED");
  console.log("PO completion, finance and concurrent write guards passed.");
}

async function verifyPoClosureAndRecap(expired, open, owner, outsider) {
  const po = await makePo("recap");
  const withoutDeadline = await makePo("no-deadline");
  await prisma.preOrder.update({
    where: { id: withoutDeadline.id },
    data: { orderDeadline: null },
  });
  const recapPath = `/api/pos/${po.id}/recap/by-product`;
  const closePath = `/api/pos/${po.id}/close`;
  const workerEnabled = process.env.MERCHEE_TEST_PO_WORKER === "1";
  const runWorker = () =>
    promisify(execFile)(process.execPath, [
      "scripts/close-expired-pos.ts",
      "--once",
    ]);

  assert.equal((await api(recapPath, owner)).status, 409);
  assert.equal((await api(recapPath, outsider)).status, 403);
  assert.equal((await api(closePath, outsider, {})).status, 403);

  const pkg = await prisma.package.create({
    data: { poId: po.id, name: "Paket rekap", packagePrice: 5000 },
  });
  const vendor = await prisma.vendor.create({
    data: { id: recapVendorId, name: "Vendor rekap", category: "Konveksi" },
  });
  const shirt = await prisma.product.create({
    data: {
      poId: po.id,
      name: "Kaos rekap",
      price: 5000,
      vendorId: vendor.id,
    },
  });
  const order = await prisma.order.create({
    data: {
      poId: po.id,
      buyerId: ids.api,
      fullName: "Pembeli fixture",
      totalAmount: 15000,
      status: "REJECTED",
      items: {
        create: [1, 2].map((quantity) => ({
          productId: shirt.id,
          packageId: quantity === 1 ? pkg.id : null,
          quantity,
          unitPriceSnapshot: 5000,
          selectedOptions:
            quantity === 1
              ? { Ukuran: "L", Lengan: "Pendek" }
              : { Lengan: "Pendek", Ukuran: "M" },
        })),
      },
    },
    include: { items: true },
  });
  await prisma.orderItem.update({
    where: { id: order.items.find((line) => line.quantity === 2).id },
    data: { selectedOptions: { Lengan: "Pendek", Ukuran: "L" } },
  });

  let manual;
  if (workerEnabled) {
    const draft = await makePo("expired-draft");
    await prisma.preOrder.update({
      where: { id: draft.id },
      data: {
        status: "DRAFT",
        orderDeadline: expired.orderDeadline,
        publishedAt: null,
      },
    });
    await prisma.$executeRaw`
      UPDATE "PreOrder"
      SET "orderDeadline" = date_trunc('milliseconds', statement_timestamp() AT TIME ZONE 'UTC')
      WHERE "id" = ${po.id}
    `;
    [manual] = await Promise.all([api(closePath, owner, {}), runWorker()]);
    const expiredDetail = (await api(`/api/pos/${expired.id}`, owner)).json
      .data;
    assert.equal(expiredDetail.status, "CLOSED");
    assert.ok(expiredDetail.closedAt);
    for (const [fixture, status] of [
      [open, "OPEN"],
      [withoutDeadline, "OPEN"],
      [draft, "DRAFT"],
    ]) {
      const row = await prisma.preOrder.findUniqueOrThrow({
        where: { id: fixture.id },
      });
      assert.equal(row.status, status);
      assert.equal(row.closedAt, null);
    }
    await runWorker();
    assert.equal(
      (await api(`/api/pos/${expired.id}`, owner)).json.data.closedAt,
      expiredDetail.closedAt,
    );
  } else {
    manual = await api(closePath, owner, {});
  }
  assert.ok(manual.status === 200 || (workerEnabled && manual.status === 409));
  const closed = (await api(`/api/pos/${po.id}`, owner)).json.data;
  assert.equal(closed.status, "CLOSED");
  assert.ok(closed.closedAt);
  if (manual.status === 200)
    assert.equal(closed.closedAt, manual.json.data.closedAt);
  assert.equal(
    (await api(closePath, owner, {})).json.error.code,
    "INVALID_STATUS",
  );
  assert.equal((await api(recapPath, outsider)).status, 403);

  const recap = await api(recapPath, owner);
  assert.equal(recap.status, 200);
  assert.deepEqual(recap.json.data.products, [
    {
      productId: shirt.id,
      name: shirt.name,
      vendorName: vendor.name,
      totalQty: 3,
      variantBreakdown: [
        { selectedOptions: { Ukuran: "L", Lengan: "Pendek" }, qty: 3 },
      ],
    },
  ]);
  assert.deepEqual(
    (await api(`${recapPath}?vendorId=${vendor.id}`, owner)).json.data.products,
    recap.json.data.products,
  );
  assert.deepEqual(
    (await api(`${recapPath}?vendorId=unassigned`, owner)).json.data.products,
    [],
  );
  const empty = await makePo("empty-recap");
  assert.equal(
    (await api(`/api/pos/${empty.id}/close`, owner, {})).status,
    200,
  );
  assert.deepEqual(
    (await api(`/api/pos/${empty.id}/recap/by-product`, owner)).json.data
      .products,
    [],
  );
  console.log("PO closure and product recap passed.");
}

function proofFixture(format) {
  return sharp({
    create: { width: 18, height: 12, channels: 3, background: "#2f5ce8" },
  })
    .toFormat(format)
    .toBuffer();
}

async function verifySprintOne(owner, outsider, paidBuyer, lateBuyer) {
  const po = await makePo("workflow");
  const path = `/api/pos/${po.id}`;
  const subsection = po.subsections[0];
  const other = await prisma.subsection.create({
    data: {
      poId: po.id,
      name: "Bidang kedua",
      hrName: "HR kedua",
      hrWhatsapp: "628000000001",
    },
  });
  const hr = `/api/hr/subsections/${subsection.hrAccessToken}`;
  const product = await prisma.product.create({
    data: {
      poId: po.id,
      name: "Kaos Sprint 1",
      price: 40000,
      costPerPiece: 20000,
      vendorName: "Vendor Sprint 1",
      vendorSource: "Konveksi",
    },
  });
  const pkg = await prisma.package.create({
    data: {
      poId: po.id,
      name: "Paket Sprint 1",
      packagePrice: 30000,
      items: { create: { productId: product.id, quantity: 1 } },
    },
  });
  const createOrder = (buyer, field, status, packageId) =>
    prisma.order.create({
      data: {
        poId: po.id,
        buyerId: buyer,
        subsectionId: field,
        status,
        totalAmount: packageId ? 30000 : 40000,
        fullName: status,
        items: {
          create: {
            productId: product.id,
            packageId,
            quantity: 1,
            unitPriceSnapshot: 40000,
            selectedOptions: {},
          },
        },
      },
    });
  const paid = await createOrder(ids.api, subsection.id, "PAID", pkg.id);
  const late = await createOrder(
    ids.browser,
    other.id,
    "PENDING_VERIFICATION",
    null,
  );
  const load = (suffix) => api(path + suffix, owner);
  const write = (suffix, body, method) =>
    api(path + suffix, owner, body, method);
  const status = async (order) =>
    (await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status;
  const binary = (suffix, options = {}) =>
    fetch(base + path + suffix, { headers: owner.headers, ...options });

  assert.equal((await write("/close", {})).status, 200);
  assert.equal((await api(hr, null)).status, 404);
  assert.equal((await api(path + "/vendor-orders", outsider)).status, 403);
  assert.equal((await load("/recap/by-buyer")).json.data.buyers.length, 2);
  assert.equal(
    (await load("/recap/by-subsection")).json.data.subsections.reduce(
      (sum, s) => sum + s.products[0].totalQty,
      0,
    ),
    2,
  );
  const xlsx = await binary("/recap/export");
  assert.equal(xlsx.status, 200);
  const { default: ExcelJS } = await import("exceljs");
  const book = await new ExcelJS.Workbook().xlsx.load(await xlsx.arrayBuffer());
  assert.equal(book.worksheets.length, 3);
  assert.equal(book.worksheets[0].getCell("D2").value, 2);

  const form = new FormData();
  form.set("poId", po.id);
  form.set("kind", "VENDOR_PROOF");
  form.set(
    "file",
    new File([await proofFixture("png")], "bukti.png", { type: "image/png" }),
  );
  const uploaded = await fetch(base + "/api/uploads", {
    method: "POST",
    body: form,
    headers: owner.headers,
  });
  const proof = (await uploaded.json()).data?.fileUrl;
  assert.equal(uploaded.status, 201);
  workflowAssetIds.add(proof.split("/").at(-1));
  assert.equal(
    (await fetch(base + proof, { headers: outsider.headers })).status,
    404,
  );
  assert.equal(
    (await fetch(base + proof, { headers: owner.headers })).status,
    200,
  );

  const [vendor] = (await load("/vendor-orders")).json.data.orders;
  const body = {
    proofUrl: proof,
    bankAccount: {
      providerCode: "BCA",
      accountNumber: "1111111111",
      accountName: "Vendor",
    },
  };
  // Pesanan vendor terkirim bersama bukti DP/bayar penuhnya.
  const sent = await Promise.all([
    write(`/vendor-orders/${vendor.id}/dp-payment`, body),
    write(`/vendor-orders/${vendor.id}/dp-payment`, body),
  ]);
  assert.ok(sent.every((result) => result.status === 200));
  assert.equal(
    (await write(`/vendor-orders/${vendor.id}/send`, body)).status,
    409,
  );
  // Semua vendor selesai dibayar: produksi tercatat mulai.
  assert.equal(await status(paid), "IN_PRODUCTION");
  assert.equal(await status(late), "PENDING_VERIFICATION");
  const spec = await binary(`/vendor-orders/${vendor.id}/export-spec`);
  assert.equal(spec.status, 200);
  assert.match(
    Buffer.from(await spec.arrayBuffer()).toString("ascii"),
    /^%PDF-/,
  );

  assert.equal(
    (
      await write(`/vendor-orders/${vendor.id}/final-payment`, {
        finalProofUrl: proof,
      })
    ).status,
    200,
  );
  const [row] = (await load("/production")).json.data.arrivalChecklist;
  assert.equal(row.promisedQty, 2);
  const arrival = {
    productId: product.id,
    variantKey: row.variantKey,
    receivedQty: 1,
    shortages: [{ subsectionId: subsection.id, missingQty: 1 }],
  };
  assert.equal(
    (await write("/arrivals", { items: [arrival] })).json.data.allArrived,
    true,
  );
  assert.equal((await write("/arrivals", { items: [arrival] })).status, 200);
  assert.equal(await prisma.arrivalRecord.count({ where: { poId: po.id } }), 1);
  assert.equal(await status(paid), "READY_FOR_PICKUP");
  assert.equal(
    (await write(`/orders/${late.id}/claim`, { claimed: true }, "PATCH"))
      .status,
    409,
  );
  assert.equal(
    (await api(hr + "/confirm-receipt", null, { status: "RECEIVED" })).status,
    200,
  );
  const distribution = (await load("/distribution")).json.data;
  const shortage = distribution.subsections.find(
    ({ id }) => id === subsection.id,
  );
  // Bidang selesai baru saat semua anggota yang lunas sudah mengambil.
  assert.equal(shortage.status, "SHORTAGE");
  assert.equal(shortage.shortageCount, 1);
  assert.equal((await api(hr, null)).json.data.shortageCount, 1);
  assert.equal(
    (
      await api(
        hr + `/members/${late.id}/claim`,
        null,
        { claimed: true },
        "PATCH",
      )
    ).status,
    404,
  );
  assert.equal(
    (await api(hr + "/claim-all", null, {})).json.data.updatedCount,
    1,
  );
  assert.equal(await status(paid), "PICKED_UP");
  const taken = (await load("/distribution")).json.data.subsections.find(
    ({ id }) => id === subsection.id,
  );
  assert.equal(taken.status, "COMPLETED");
  assert.equal(
    (await write(`/orders/${paid.id}/claim`, { claimed: false }, "PATCH"))
      .status,
    200,
  );
  assert.equal(await status(paid), "READY_FOR_PICKUP");
  assert.equal(
    (
      await api(
        hr + `/members/${paid.id}/claim`,
        null,
        { claimed: true },
        "PATCH",
      )
    ).status,
    200,
  );
  assert.equal(
    (await write(`/orders/${late.id}/verify`, { action: "APPROVE" }, "PATCH"))
      .json.data.status,
    "READY_FOR_PICKUP",
  );

  assert.equal(
    (await api(apiPath(po) + "/my-order", paidBuyer)).json.data.order.status,
    "PICKED_UP",
  );
  assert.equal(
    (await api(apiPath(po) + "/my-order", lateBuyer)).json.data.order.status,
    "READY_FOR_PICKUP",
  );
  const financeHeaders = new Headers(owner.headers);
  financeHeaders.set("Content-Type", "application/json");
  financeHeaders.set("Origin", base);
  const finance = await binary("/finance/export", {
    method: "POST",
    headers: financeHeaders,
    body: JSON.stringify({
      format: "PDF",
      sections: ["SUMMARY", "VENDOR_PAYMENTS"],
    }),
  });
  assert.equal(finance.status, 200);
  assert.match(
    Buffer.from(await finance.arrayBuffer()).toString("ascii"),
    /^%PDF-/,
  );
  assert.equal((await write("/complete", {})).status, 200);
  // PO Selesai: yang baru mengambil belakangan masih bisa dicentang.
  assert.equal((await api(hr + "/claim-all", null, {})).status, 200);
  const copy = await write("/duplicate", {
    title: "Salinan Sprint 1",
    targetType: "STAFF",
    organizationId,
  });
  assert.equal(copy.status, 201);
  poIds.push(copy.json.data.newPoId);
  const cloned = await prisma.preOrder.findUniqueOrThrow({
    where: { id: copy.json.data.newPoId },
    include: {
      products: true,
      packages: { include: { items: true } },
      subsections: true,
      orders: true,
      vendorOrders: true,
    },
  });
  assert.equal(cloned.status, "DRAFT");
  assert.equal(cloned.orderDeadline, null);
  assert.equal(cloned.orders.length, 0);
  assert.equal(cloned.vendorOrders.length, 0);
  assert.notEqual(
    cloned.subsections[0].hrAccessToken,
    subsection.hrAccessToken,
  );
  assert.equal(cloned.packages[0].items[0].productId, cloned.products[0].id);
  console.log(
    "Sprint 1 recap, vendor, production, HR, finance export and duplication passed.",
  );
}

async function verifySizeChanges(order, po, shirtId, first, second, owner) {
  const shirt = order.items.find(({ productId }) => productId === shirtId);
  const otherLine = order.items.find(({ productId }) => productId !== shirtId);
  const path = `/api/orders/${order.id}/options`;
  const change = {
    orderItemId: shirt.id,
    selectedOptions: { Ukuran: "XL", Lengan: "Panjang" },
  };
  const update = (items, revision = null, session = first) =>
    api(path, session, { items, revision }, "PATCH");
  const current = () =>
    prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: true, statusHistory: true },
    });

  assert.equal((await update([change], null, null)).status, 401);
  assert.equal((await update([change], null, second)).status, 404);
  assert.equal((await update([change], null, owner)).status, 404);
  assert.equal((await update([change])).json.error.code, "SIZE_CHANGE_CLOSED");
  await prisma.order.update({
    where: { id: order.id },
    data: { status: "PAID", statusHistory: { create: { status: "PAID" } } },
  });
  const paid = await current();
  for (const selection of [
    { Ukuran: "Tidak tersedia", Lengan: "Panjang" },
    { Ukuran: "XL" },
    { Ukuran: "XL", Lengan: "Panjang", TidakAda: "A" },
  ]) {
    const invalid = await update([{ ...change, selectedOptions: selection }]);
    assert.equal(invalid.json.error.code, "INVALID_VARIANTS");
  }
  for (const items of [
    [change, change],
    [change, { ...change, orderItemId: otherLine.id }],
    [change, { ...change, orderItemId: "item-order-lain" }],
  ]) {
    assert.equal((await update(items)).json.error.code, "INVALID_ITEMS");
  }
  assert.equal((await current()).optionsUpdatedAt, null);
  assert.deepEqual(
    (await current()).items.find(({ id }) => id === shirt.id).selectedOptions,
    shirt.selectedOptions,
  );

  const [firstSave, retry] = await Promise.all([
    update([change]),
    update([change]),
  ]);
  assert.equal(firstSave.status, 200);
  assert.equal(retry.status, 200);
  assert(firstSave.json.data.optionsUpdatedAt);
  assert.equal(
    retry.json.data.optionsUpdatedAt,
    firstSave.json.data.optionsUpdatedAt,
  );
  const revision = firstSave.json.data.optionsUpdatedAt;
  const edit = (Ukuran) => [
    { ...change, selectedOptions: { Ukuran, Lengan: "Pendek" } },
  ];
  assert.equal((await update(edit("M"))).json.error.code, "OPTIONS_CHANGED");
  const competing = await Promise.all([
    update(edit("M"), revision),
    update(edit("S"), revision),
  ]);
  assert.deepEqual(competing.map(({ status }) => status).sort(), [200, 409]);

  const after = await current();
  const winner = competing.find(({ status }) => status === 200).json.data;
  const revised = after.items.find(({ id }) => id === shirt.id);
  assert.equal(after.totalAmount, paid.totalAmount);
  assert.equal(after.status, "PAID");
  assert.deepEqual(after.statusHistory, paid.statusHistory);
  assert.equal(revised.quantity, shirt.quantity);
  assert.equal(revised.unitPriceSnapshot, shirt.unitPriceSnapshot);
  assert.equal(revised.packageId, shirt.packageId);
  assert.deepEqual(revised.selectedOptions, winner.items[0].selectedOptions);
  assert.equal(after.optionsUpdatedAt.toISOString(), winner.optionsUpdatedAt);
  assert.deepEqual(
    (await api(apiPath(po) + "/my-order", first)).json.data.order.items.find(
      ({ id }) => id === shirt.id,
    ).selectedOptions,
    revised.selectedOptions,
  );

  await prisma.preOrder.update({
    where: { id: po.id },
    data: { status: "CLOSED" },
  });
  assert.equal(
    (await update([change], winner.optionsUpdatedAt)).json.error.code,
    "SIZE_CHANGE_CLOSED",
  );
  await prisma.preOrder.update({
    where: { id: po.id },
    data: { status: "OPEN", sizeChangeDeadline: new Date() },
  });
  assert.equal(
    (await update([change], winner.optionsUpdatedAt)).json.error.code,
    "SIZE_CHANGE_CLOSED",
  );
  await prisma.preOrder.update({
    where: { id: po.id },
    data: { sizeChangeDeadline: po.sizeChangeDeadline },
  });
  assert.equal(
    (await current()).optionsUpdatedAt.toISOString(),
    winner.optionsUpdatedAt,
  );
  console.log(
    "Size-change API passed: ownership, validation, atomicity, deadline, replay and stale tabs.",
  );
}

async function verifyPayment(orderId, poId, otherPoId, buyer, other, pic) {
  assert(
    isAbsolute(proofDirectory),
    "Use an absolute folder shared with the local test server.",
  );
  proofOrderIds.add(orderId);
  const path = `/api/orders/${orderId}/payment-proof`;
  const [method, foreign] = await Promise.all(
    [poId, otherPoId].map((id) =>
      prisma.paymentMethod.findFirstOrThrow({ where: { poId: id } }),
    ),
  );
  const png = await proofFixture("png");
  const jpg = await proofFixture("jpeg");
  const get = (session) => fetch(base + path, { headers: session?.headers });
  const submit = ({
    bytes = png,
    paymentMethodId = method.id,
    status = "UNPAID",
    revision = "",
    session = buyer,
  } = {}) => {
    const body = new FormData();
    body.set("status", status);
    body.set("revision", revision);
    body.set("paymentMethodId", paymentMethodId);
    body.set("proof", new File([bytes], "receipt.png", { type: "image/png" }));
    const headers = new Headers(session.headers);
    headers.set("Origin", base);
    return fetch(base + path, { method: "POST", headers, body });
  };
  const readOrder = () =>
    prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { statusHistory: true },
    });
  const pendingCount = ({ statusHistory }) =>
    statusHistory.filter(({ status }) => status === "PENDING_VERIFICATION")
      .length;
  const folder = join(proofDirectory, orderId);

  assert.equal((await get()).status, 401);
  assert.equal((await get(pic)).status, 404);
  assert.equal((await submit({ session: other })).status, 404);
  assert.equal((await submit({ session: pic })).status, 404);
  assert.equal((await submit({ paymentMethodId: foreign.id })).status, 400);
  assert.equal(
    (await submit({ bytes: new Uint8Array([1, 2, 3]) })).status,
    400,
  );
  assert.equal((await submit({ bytes: png.subarray(0, 30) })).status, 400);
  assert.equal(
    (await submit({ bytes: new Uint8Array(5 * 1024 * 1024 + 1) })).status,
    413,
  );

  await mkdir(proofDirectory, { recursive: true });
  await writeFile(folder, "fixture that prevents mkdir", { flag: "wx" });
  try {
    assert.equal((await submit()).status, 503);
    const unchanged = await readOrder();
    assert.equal(unchanged.status, "UNPAID");
    assert.equal(unchanged.proofImageUrl, null);
    assert.equal(pendingCount(unchanged), 0);
  } finally {
    await unlink(folder);
  }

  await prisma.preOrder.update({
    where: { id: poId },
    data: { status: "CLOSED", orderDeadline: new Date(Date.now() - 60_000) },
  });
  const responses = await Promise.all([submit(), submit()]);
  assert.deepEqual(
    responses.map(({ status }) => status),
    [200, 200],
  );
  const accepted = await responses[0].json();
  assert.deepEqual(await responses[1].json(), accepted);
  assert.deepEqual(await (await submit()).json(), accepted);
  const firstUpload = await readOrder();
  assert.equal(firstUpload.status, "PENDING_VERIFICATION");
  assert.equal(firstUpload.paymentMethodId, method.id);
  assert.equal(pendingCount(firstUpload), 1);
  assert.deepEqual(await readdir(folder), [firstUpload.proofImageUrl]);
  assert.equal((await get(other)).status, 404);
  for (const session of [buyer, pic]) {
    const response = await get(session);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "image/png");
    assert.match(response.headers.get("Cache-Control"), /no-store/);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  }

  // The PIC verification route is still a stub, so use a persisted fixture.
  await prisma.order.update({
    where: { id: orderId },
    data: {
      status: "REJECTED",
      rejectionReason: "Nominal salah.",
      statusHistory: { create: { status: "REJECTED", note: "Nominal salah." } },
    },
  });
  assert.equal((await submit()).status, 409);
  assert.equal(
    (
      await submit({
        status: "REJECTED",
        revision: firstUpload.proofUploadedAt.toISOString(),
        bytes: jpg,
      })
    ).status,
    200,
  );
  const replacement = await readOrder();
  assert.equal(replacement.rejectionReason, null);
  assert.equal(pendingCount(replacement), 2);
  assert(
    replacement.statusHistory.some(({ note }) =>
      note?.includes("Nominal salah."),
    ),
  );
  assert((await readdir(folder)).includes(firstUpload.proofImageUrl));
  assert.notEqual(replacement.proofImageUrl, firstUpload.proofImageUrl);
  const response = await get(pic);
  assert.equal(response.headers.get("Content-Type"), "image/jpeg");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), jpg);
  console.log(
    "Payment API passed: duplicate submit, retry, validation, private access, storage failure, late payment and replacement.",
  );
}

async function verifyBrowser(
  playwrightEntry,
  session,
  owner,
  open,
  closed,
  noBidang,
) {
  const { chromium } = await import(pathToFileURL(playwrightEntry).href);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const directory = process.env.MERCHEE_SCREENSHOT_DIR;
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    if (directory) await mkdir(directory, { recursive: true });
    await context.addCookies(
      session.cookies.map(({ domain, path, ...cookie }) => ({
        ...cookie,
        domain: domain || "localhost",
        path: path || "/",
      })),
    );
    const page = await context.newPage();
    page.setDefaultTimeout(25_000);
    const catalogPath = `/po/${open.publicSlug}`;
    const path = (po) => `/po/${po.publicSlug}`;
    const heading = (name) =>
      page
        .getByRole("heading", { name, exact: true })
        .waitFor({ timeout: 25_000 });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const choose = (name, scope = page) =>
      scope
        .locator("label")
        .filter({
          has: page.getByRole("radio", { name, exact: true }),
        })
        .click();
    const shot = async (name) => {
      if (directory)
        await page.screenshot({
          path: join(directory, `${name}.png`),
          animations: "disabled",
        });
    };
    const assertFits = async (expectedWidth) => {
      const dimensions = await page.evaluate(() => ({
        width: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
      }));
      assert.equal(dimensions.width, expectedWidth);
      assert.equal(dimensions.scroll, expectedWidth, "horizontal overflow");
    };

    const oauth = await browser.newPage();
    oauth.setDefaultTimeout(25_000);
    let oauthState;
    try {
      const sessionCookie = session.cookies.find(({ name }) =>
        name.endsWith(".session_token"),
      );
      assert.ok(sessionCookie);
      await oauth
        .context()
        .addCookies([
          { name: sessionCookie.name, value: "stale-cookie", url: base },
        ]);
      await oauth.goto(`${base}/login?callbackUrl=%2Fpesanan%3Ftab%3Daktif`);
      await oauth
        .getByRole("button", { name: "Masuk dengan Google", exact: true })
        .and(oauth.locator("button:enabled"))
        .waitFor();
      assert.equal(new URL(oauth.url()).pathname, "/login");
      assert.equal(
        new URL(oauth.url()).searchParams.get("callbackUrl"),
        "/pesanan?tab=aktif",
      );
      assert.ok(
        !(await oauth.context().cookies()).some(
          ({ name }) => name === sessionCookie.name,
        ),
        "The login page must expire an invalid session cookie before sign-in.",
      );

      await oauth.route("https://accounts.google.com/**", (route) => {
        oauthState = new URL(route.request().url()).searchParams.get("state");
        return route.fulfill({
          status: 200,
          body: "Google OAuth navigation intercepted.",
        });
      });
      await oauth.goto(base + catalogPath);
      const [response] = await Promise.all([
        oauth.waitForResponse(
          (result) =>
            new URL(result.url()).pathname === "/api/auth/sign-in/social",
        ),
        oauth
          .getByRole("button", { name: "Masuk dengan Google", exact: true })
          .click(),
      ]);
      assert.equal(response.status(), 200);
      const { provider, callbackURL } = response.request().postDataJSON();
      assert.equal(provider, "google");
      const continuation = new URL(callbackURL, base);
      assert.equal(continuation.pathname, "/login/lanjut");
      assert.equal(continuation.searchParams.get("next"), catalogPath);
      await oauth.waitForURL("https://accounts.google.com/**");
      assert.equal(
        new URL(oauth.url()).searchParams.get("redirect_uri"),
        `${base}/api/auth/callback/google`,
      );
    } finally {
      await oauth.close();
      if (oauthState) {
        await prisma.verification.deleteMany({
          where: {
            value: { contains: `"oauthState":${JSON.stringify(oauthState)}` },
          },
        });
      }
    }

    await page.goto(
      `${base}/login/lanjut?next=${encodeURIComponent(catalogPath)}`,
    );
    await page.waitForURL(base + catalogPath);
    await heading("Pesan merch staff");
    assert(
      (
        await prisma.user.findUniqueOrThrow({ where: { id: ids.browser } })
      ).roles.includes("BUYER"),
    );
    await button("Pilih paket").click();
    assert(await button("Lanjut").isDisabled());
    await choose("L");
    await choose("Pendek");
    assert(await button("Lanjut").isEnabled());
    assert.equal(
      await page.getByRole("status").filter({ hasText: "Rp110.000" }).count(),
      1,
    );
    await assertFits(390);
    await shot("14-catalog-390");
    await page.setViewportSize({ width: 360, height: 800 });
    await assertFits(360);
    await button("Tambah Tumbler").click();
    assert(await button("Lanjut").isDisabled());
    await choose("Biru");
    assert.equal(
      await page.getByRole("status").filter({ hasText: "Rp175.000" }).count(),
      1,
    );
    const addVariant = button("Tambah varian lain untuk Tumbler");
    await addVariant.click();
    assert(await button("Lanjut").isDisabled());
    await choose(
      "Putih",
      page.getByRole("group", { name: "Pilihan 2", exact: true }),
    );
    for (let i = 0; i < 3; i++)
      await button("Tambah Tumbler pilihan 2").click();
    await addVariant.click();
    assert(await button("Lanjut").isDisabled());
    await button("Kurangi Tumbler pilihan 3").click();
    assert(await button("Lanjut").isEnabled());
    await page.getByRole("status").filter({ hasText: "Rp435.000" }).waitFor();
    const shirtCard = page.locator('[data-slot="card"]').filter({
      has: page.getByRole("heading", { name: "Kaos", exact: true }),
    });
    await button("Tambah Kaos").click();
    const firstShirt = shirtCard.getByRole("group", {
      name: "Pilihan 1",
      exact: true,
    });
    await choose("M", firstShirt);
    await choose("Pendek", firstShirt);
    await button("Tambah varian lain untuk Kaos").click();
    const secondShirt = shirtCard.getByRole("group", {
      name: "Pilihan 2",
      exact: true,
    });
    await choose("L", secondShirt);
    await choose("Panjang", secondShirt);
    const total = "Rp605.000";
    await page.getByRole("status").filter({ hasText: total }).waitFor();
    await assertFits(360);
    await shot("14-catalog-360");
    for (const width of [480, 640, 768, 900, 1023, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await assertFits(width);
      const main = await page.getByRole("main").boundingBox();
      assert.equal(
        main.width,
        Math.min(width, 1200),
        `buyer width at ${width}px`,
      );
      const action = await button("Lanjut").evaluate((element) => ({
        width: element.parentElement.getBoundingClientRect().width,
        position: getComputedStyle(element.parentElement).position,
      }));
      assert.equal(action.position, width < 1024 ? "fixed" : "static");
      if (width < 1024) assert.equal(action.width, width);
      assert(await button("Lanjut").isEnabled());
      if (width === 768) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot("package-catalog-768");
      }
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.equal(
      await page.getByRole("status").filter({ hasText: total }).count(),
      1,
    );
    await shot("package-catalog-1280");
    await page.setViewportSize({ width: 360, height: 800 });
    await button("Lanjut").click();
    await heading("Data kamu");
    await assertFits(360);
    await page.getByText("Tumbler · Biru", { exact: true }).waitFor();
    await page.getByText("Tumbler × 4 · Putih", { exact: true }).waitFor();
    assert.equal(
      await page.getByLabel("Nama lengkap").inputValue(),
      "Raka Pratama",
    );
    await button("Lanjut ke pembayaran").click();
    await page.getByText("Pilih bidang kamu.", { exact: true }).waitFor();
    await page.getByLabel("Bidang").selectOption({ label: "Kreatif" });
    assert.equal(
      await page.getByText("Pilih bidang kamu.", { exact: true }).count(),
      0,
    );
    await shot("16-data-360");
    await button("Kembali").click();
    await heading("Pesan merch staff");
    await button("Lanjut").click();
    await button("Lanjut ke pembayaran").click();
    await page.waitForURL(`${base}${catalogPath}/pesanan`);
    await heading("Belum bayar");
    await page.reload();
    await heading("Belum bayar");
    await page.getByText(total, { exact: true }).waitFor();
    await page.getByText("Kaos · L · Pendek", { exact: true }).waitFor();
    await page.getByText("Tumbler · Biru", { exact: true }).waitFor();
    await page.getByText("Tumbler × 4 · Putih", { exact: true }).waitFor();
    await assertFits(360);
    await shot("19-order-360");
    await page.goto(base + catalogPath);
    await page.waitForURL(`${base}${catalogPath}/pesanan`);

    if (proofDirectory) {
      const ownOrder = await prisma.order.findFirstOrThrow({
        where: { buyerId: ids.browser, poId: open.id },
      });
      proofOrderIds.add(ownOrder.id);
      await prisma.preOrder.update({
        where: { id: open.id },
        data: {
          status: "CLOSED",
          closedAt: new Date(),
          orderDeadline: new Date(Date.now() - 1_000),
        },
      });
      await page.goto(base + catalogPath);
      await page.waitForURL(`${base}${catalogPath}/pesanan`);
      await page.getByText(/sudah lewat\. Kamu masih bisa bayar\./).waitFor();
      await page
        .getByRole("link", { name: "Ke halaman pilih peran" })
        .waitFor();
      await page.getByText(`Bayar ${total}`, { exact: true }).click();
      await heading("Bayar");
      await page
        .getByText(/sudah lewat\. Kamu masih bisa kirim bukti transfer\./)
        .waitFor();
      await button("Kembali ke pesanan").click();
      await heading("Belum bayar");
      await page.getByText(`Bayar ${total}`, { exact: true }).click();
      await heading("Bayar");
      await assertFits(360);
      await page.getByText("GoPay", { exact: true }).click();
      await page.getByText("081234567890", { exact: true }).waitFor();
      await context.grantPermissions(["clipboard-read", "clipboard-write"], {
        origin: base,
      });
      await button("Salin").click();
      await page
        .getByText("Nomor berhasil disalin.", { exact: true })
        .waitFor();
      assert(await button("Kirim bukti").isDisabled());
      await shot("17-payment-360");
      const fileInput = page.getByLabel("Bukti transfer", { exact: true });
      const fixtureUpload = {
        name: "bukti-fixture.png",
        mimeType: "image/png",
        buffer: await proofFixture("png"),
      };
      await fileInput.setInputFiles(fixtureUpload);
      await page.getByAltText("Pratinjau bukti transfer").waitFor();
      await shot("18-payment-360");
      page.once("dialog", (dialog) => dialog.dismiss());
      await button("Kembali ke pesanan").click();
      await heading("Bayar");
      await page.route(
        `**/api/orders/${ownOrder.id}/payment-proof`,
        async (route) => {
          const committed = await route.fetch();
          assert.equal(committed.status(), 200);
          await route.abort("connectionreset");
        },
        { times: 1 },
      );
      await button("Kirim bukti").click();
      await page
        .getByText("Bukti belum bisa dikirim. Coba lagi.", { exact: true })
        .waitFor();
      await page.getByAltText("Pratinjau bukti transfer").waitFor();
      await button("Kirim bukti").click();
      await heading("Menunggu verifikasi");
      assert.equal(
        await prisma.orderStatusHistory.count({
          where: { orderId: ownOrder.id, status: "PENDING_VERIFICATION" },
        }),
        1,
      );
      await page.reload();
      await heading("Menunggu verifikasi");
      const proofButton = button("Lihat bukti yang dikirim");
      const proofDialog = page.getByRole("dialog", {
        name: "Bukti pembayaran",
      });
      const orderUrl = page.url();
      await proofButton.click();
      const proofImage = proofDialog.getByAltText(
        "Bukti transfer yang dikirim",
      );
      await proofImage.waitFor();
      await page.waitForFunction(() => {
        const image = document.querySelector(
          '[alt="Bukti transfer yang dikirim"]',
        );
        return image instanceof HTMLImageElement && image.naturalWidth > 0;
      });
      assert.equal(context.pages().length, 1);
      assert.equal(page.url(), orderUrl);
      await proofImage.click();
      assert(await proofDialog.isVisible());
      await page.touchscreen.tap(4, 4);
      await proofDialog.waitFor({ state: "hidden" });
      await proofButton.click();
      await proofDialog.waitFor();
      await page.keyboard.press("Escape");
      await proofDialog.waitFor({ state: "hidden" });
      await shot("20-payment-pending-360");
      await prisma.order.update({
        where: { id: ownOrder.id },
        data: {
          status: "REJECTED",
          rejectionReason: "Nominal salah.",
          statusHistory: {
            create: { status: "REJECTED", note: "Nominal salah." },
          },
        },
      });
      await page.reload();
      await heading("Bukti ditolak");
      await page.getByText("Nominal salah.", { exact: true }).waitFor();
      await page
        .getByText(/sudah lewat\. Kamu masih bisa unggah ulang bukti\./)
        .waitFor();
      await shot("21-payment-rejected-360");
      await page.getByText("Unggah ulang bukti", { exact: true }).click();
      await heading("Bayar");
      await fileInput.setInputFiles(fixtureUpload);
      await page.setViewportSize({ width: 1280, height: 900 });
      await assertFits(1280);
      await shot("18-payment-1280");
      await button("Kirim bukti").click();
      await heading("Menunggu verifikasi");
      await proofButton.click();
      await proofDialog.waitFor();
      await page.mouse.click(4, 4);
      await proofDialog.waitFor({ state: "hidden" });
      await page.setViewportSize({ width: 360, height: 800 });
      console.log(
        "Payment browser passed: back, unsent proof confirmation, preview, proof dialog dismissal and replacement at 360/1280px.",
      );

      // The PIC, production and distribution endpoints still return fixture
      // responses. Persist their expected database writes for buyer tracking.
      const activeStep = page.locator('[aria-current="step"]');
      await activeStep.getByText(/Bukti sebelumnya ditolak/).waitFor();
      const advance = async (status, label, fields = {}) => {
        const createdAt = new Date();
        await prisma.order.update({
          where: { id: ownOrder.id },
          data: {
            ...fields,
            status,
            statusHistory: { create: { status, createdAt } },
          },
        });
        await page.reload();
        await heading(label);
        await activeStep.getByText(label, { exact: true }).waitFor();
        const date = fields.claimedAt ?? createdAt;
        await activeStep
          .locator(`time[datetime="${date.toISOString()}"]`)
          .waitFor();
      };

      // Restore the fixture schedule for the separate pre-close edit case.
      await prisma.preOrder.update({
        where: { id: open.id },
        data: {
          status: "OPEN",
          closedAt: null,
          orderDeadline: open.orderDeadline,
        },
      });
      await advance("PAID", "Lunas");
      await page.getByText("Paket Staff", { exact: true }).waitFor();
      await page.getByText("Kaos · L · Pendek", { exact: true }).waitFor();
      await page.getByText("Barang tambahan", { exact: true }).waitFor();
      await page.getByText(total, { exact: true }).waitFor();
      assert.equal(await proofButton.count(), 0);
      await shot("22-tracking-paid-360");
      const resize = button("Ganti ukuran");
      const sizing = page.getByRole("dialog", { name: "Ganti ukuran Kaos" });
      await resize.click();
      await sizing.waitFor();
      assert.equal(await sizing.getAttribute("data-slot"), "drawer-popup");
      const selectShirt = () =>
        sizing
          .getByRole("combobox", { name: "Barang", exact: true })
          .selectOption({
            label: "Kaos · Beli satuan · M · Pendek",
          });
      await selectShirt();
      assert(await button("Simpan perubahan").isDisabled());
      assert(await button("Lihat tabel ukuran").isDisabled());
      await sizing.getByText(/Harga tidak berubah/).waitFor();
      await choose("XL");
      await button("Ganti jadi XL Pendek").waitFor();
      await assertFits(360);
      await shot("23-size-change-360");
      await button("Batal").click();
      await sizing.waitFor({ state: "hidden" });
      await page.getByText("Kaos · L · Pendek", { exact: true }).waitFor();

      await resize.click();
      await selectShirt();
      await choose("XL");
      await choose("Panjang");
      await page.setViewportSize({ width: 390, height: 844 });
      await assertFits(390);
      await shot("23-size-change-390");
      await page.setViewportSize({ width: 1280, height: 900 });
      await sizing
        .locator("xpath=self::*[@data-slot='dialog-content']")
        .waitFor();
      await button("Ganti jadi XL Panjang").waitFor();
      await assertFits(1280);
      await shot("23-size-change-1280");

      const paid = await prisma.order.findUniqueOrThrow({
        where: { id: ownOrder.id },
      });
      await page.route(
        `**/api/orders/${ownOrder.id}/options`,
        async (route) => {
          const saved = await route.fetch();
          assert.equal(saved.status(), 200);
          await route.abort("connectionreset");
        },
        { times: 1 },
      );
      await button("Ganti jadi XL Panjang").click();
      await page.getByText("Ukuran belum bisa disimpan. Coba lagi.").waitFor();
      const saved = await prisma.order.findUniqueOrThrow({
        where: { id: ownOrder.id },
      });
      await button("Ganti jadi XL Panjang").click();
      await page
        .getByText("Ukuran pesanan berhasil diubah.", { exact: true })
        .waitFor();
      await page.getByText("Kaos · XL · Panjang", { exact: true }).waitFor();
      await page.reload();
      await page.getByText("Kaos · XL · Panjang", { exact: true }).waitFor();
      await page.getByText(total, { exact: true }).waitFor();
      await page.getByText("Kaos · L · Pendek", { exact: true }).waitFor();
      await page.getByText("Kaos · L · Panjang", { exact: true }).waitFor();
      assert.equal(
        await page.getByText("Kaos · M · Pendek", { exact: true }).count(),
        0,
      );
      const retried = await prisma.order.findUniqueOrThrow({
        where: { id: ownOrder.id },
      });
      assert.equal(retried.status, "PAID");
      assert.equal(retried.paymentMethodId, paid.paymentMethodId);
      assert.equal(retried.proofImageUrl, paid.proofImageUrl);
      assert.deepEqual(retried.proofUploadedAt, paid.proofUploadedAt);
      assert.deepEqual(retried.optionsUpdatedAt, saved.optionsUpdatedAt);

      const expiring = await context.newPage();
      try {
        await expiring.clock.install({
          time: new Date(open.sizeChangeDeadline.getTime() - 60_000),
        });
        await expiring.goto(orderUrl);
        const edit = expiring.getByRole("button", {
          name: "Ganti ukuran",
          exact: true,
        });
        await edit.click();
        const sheet = expiring.getByRole("dialog", {
          name: "Ganti ukuran Kaos",
        });
        await sheet.waitFor();
        await expiring.clock.fastForward(61_000);
        await sheet.waitFor({ state: "hidden" });
        await edit.waitFor({ state: "hidden" });
      } finally {
        await expiring.close();
      }

      await prisma.preOrder.update({
        where: { id: open.id },
        data: { sizeChangeDeadline: new Date(Date.now() - 1_000) },
      });
      await page.reload();
      await heading("Lunas");
      assert.equal(await resize.count(), 0);
      await prisma.preOrder.update({
        where: { id: open.id },
        data: { sizeChangeDeadline: open.sizeChangeDeadline },
      });
      await page.setViewportSize({ width: 360, height: 800 });
      console.log(
        "Size-change browser passed: cancel, responsive sheet and dialog, retry, unchanged price, and expiry.",
      );

      await advance("SENT_TO_VENDOR", "Dikirim ke vendor");

      await prisma.vendor.create({
        data: {
          id: trackingVendorId,
          name: "Vendor Fixture",
          category: "Konveksi",
        },
      });
      await prisma.product.updateMany({
        where: { poId: open.id },
        data: { vendorId: trackingVendorId },
      });
      const shipment = {
        vendorId: trackingVendorId,
        vendorName: "Vendor Fixture",
        sendStatus: "SENT",
        totalCost: 100_000,
      };
      await prisma.vendorOrder.create({
        data: {
          ...shipment,
          poId: closed.id,
          estimatedArrivalDate: new Date("2026-12-01T00:00:00+07:00"),
        },
      });
      await advance("IN_PRODUCTION", "Diproduksi");
      const noEstimate = page.getByText(
        "Perkiraan sampai ke panitia belum tersedia.",
        { exact: true },
      );
      await noEstimate.waitFor();
      const estimate = new Date("2026-12-08T00:00:00+07:00");
      await prisma.vendorOrder.create({
        data: { ...shipment, poId: open.id, estimatedArrivalDate: estimate },
      });
      await page.reload();
      await heading("Diproduksi");
      await activeStep
        .locator(`time[datetime="${estimate.toISOString()}"]`)
        .waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      await assertFits(390);
      await shot("24-tracking-production-390");
      await prisma.product.updateMany({
        where: { poId: open.id, name: "Tumbler" },
        data: { vendorId: null },
      });
      await page.reload();
      await noEstimate.waitFor();

      await advance("READY_FOR_PICKUP", "Siap diambil");
      await page
        .getByText("Jadwal dan lokasi pengambilan belum tersedia.")
        .waitFor();
      const distributionDate = new Date("2026-12-12T00:00:00+07:00");
      await prisma.preOrder.update({
        where: { id: open.id },
        data: { distributionDate, distributionLocation: "Sekretariat Fixture" },
      });
      await page.reload();
      await heading("Siap diambil");
      const pickupCard = page.locator('[data-slot="card"]').filter({
        has: page.getByRole("heading", { name: "Ambil dari HR Kreatif" }),
      });
      await pickupCard
        .getByText("Sekretariat Fixture", { exact: false })
        .waitFor();
      await pickupCard
        .locator(`time[datetime="${distributionDate.toISOString()}"]`)
        .waitFor();
      const hrLink = page.getByRole("link", {
        name: "Chat HR Fixture di WhatsApp",
      });
      assert.equal(
        await hrLink.getAttribute("href"),
        "https://wa.me/628000000000",
      );
      await assertFits(390);
      await shot("25-tracking-ready-390");
      await page.setViewportSize({ width: 1280, height: 900 });
      await assertFits(1280);
      await shot("25-tracking-ready-1280");

      const claimedAt = new Date();
      await advance("PICKED_UP", "Sudah diambil", { claimed: true, claimedAt });
      const claimCard = page.locator('[data-slot="card"]').filter({
        has: page.getByRole("heading", { name: "Pengambilan tercatat" }),
      });
      await claimCard
        .locator(`time[datetime="${claimedAt.toISOString()}"]`)
        .waitFor();
      await hrLink.waitFor();
      await page.setViewportSize({ width: 360, height: 800 });
      await assertFits(360);
      await shot("26-tracking-claimed-360");
      console.log(
        "Tracking browser passed: persisted status, history, estimate, pickup, HR and claim.",
      );
    }

    await page.goto(base + path(closed));
    await heading("PO sudah ditutup");
    await assertFits(360);
    await shot("15-closed-360");
    await button("Lihat pesanan saya")
      .or(page.getByRole("link", { name: "Lihat pesanan saya" }))
      .click();
    await heading("Belum ada pesanan");

    await page.goto(base + path(noBidang));
    await button("Tambah Sticker set").click();
    await button("Lanjut").click();
    await page
      .getByText("Bidang belum disiapkan oleh panitia.", { exact: true })
      .waitFor();
    assert(await button("Lanjut ke pembayaran").isDisabled());

    const picContext = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    await picContext.addCookies(owner.cookies);
    const picPage = await picContext.newPage();
    await picPage.goto(`${base}${catalogPath}/pesanan`);
    await picPage.getByRole("heading", { name: "Belum ada pesanan" }).waitFor();
    assert.equal(await picPage.getByText("Sekretariat Fixture").count(), 0);
    await picPage.goto(`${base}/dashboard/po/${noBidang.id}/dibuka`);
    await picPage.getByText("Atur bidang", { exact: true }).click();
    await picPage.getByRole("button", { name: /Tambah bidang/ }).click();
    await picPage
      .getByRole("textbox", { name: "Bidang", exact: true })
      .fill("Publikasi");
    await picPage
      .getByRole("textbox", { name: "HR pengambil", exact: true })
      .fill("HR Fixture");
    await picPage
      .getByRole("textbox", { name: "WhatsApp HR", exact: true })
      .fill("081234567890");
    await picPage.getByRole("button", { name: "Simpan bidang" }).click();
    const savedLabel = picPage
      .getByText("Publikasi", { exact: true })
      .filter({ visible: true });
    await savedLabel.waitFor();
    await picPage.reload();
    await savedLabel.waitFor();
    await picContext.close();

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(base + path(noBidang));
    await assertFits(1280);
    await button("Tambah Sticker set").click();
    await page
      .getByRole("complementary")
      .getByText("Sticker set", { exact: true })
      .waitFor();
    await shot("catalog-1280");
    await button("Lanjut").click();
    await heading("Data kamu");
    const formField = await page.getByLabel("Bidang").boundingBox();
    const summary = await page.getByRole("complementary").boundingBox();
    assert(
      summary.x > formField.x + formField.width,
      "desktop summary should sit beside checkout",
    );
    await page.getByLabel("Bidang").selectOption({ label: "Publikasi" });
    await shot("checkout-1280");
    await button("Lanjut ke pembayaran").click();
    await heading("Belum bayar");
    await assertFits(1280);
    await shot("order-1280");
    const repairedOrder = await api(apiPath(noBidang) + "/my-order", session);
    assert.equal(repairedOrder.json.data.order.subsection.name, "Publikasi");

    console.log(
      "Browser passed: mobile checkout, desktop layout and order, and published-PO bidang repair through the PIC wizard.",
    );
  } finally {
    await browser.close();
  }
}

try {
  const { open, closed, shirt, tumbler, pkg } = await seed();
  if (fixtureOnly) {
    console.log(`Open fixture: ${base}/po/${open.publicSlug}`);
    console.log(`Closed fixture: ${base}/po/${closed.publicSlug}`);
  } else {
    const expired = await makePo("expired");
    const draft = await makePo("draft");
    const noBidang = await makePo("no-bidang");
    const standalonePo = await makePo("standalone");
    const standaloneProduct = await prisma.product.create({
      data: { poId: standalonePo.id, name: "Lanyard", price: 20_000 },
    });
    const standaloneShirt = await prisma.product.create({
      data: {
        poId: standalonePo.id,
        name: "Kaos satuan",
        price: 85_000,
        variants: { create: { typeName: "Ukuran", options: ["M", "L"] } },
      },
    });
    await prisma.product.create({
      data: { poId: noBidang.id, name: "Sticker set", price: 15_000 },
    });
    const testAuth = betterAuth({ ...auth.options, plugins: [testUtils()] });
    const { test } = await testAuth.$context;
    const first = await test.login({ userId: ids.api });
    const second = await test.login({ userId: ids.browser });
    const owner = await test.login({ userId: ids.owner });
    const guest = await fetch(`${base}/po/${open.publicSlug}`, {
      redirect: "manual",
    });
    assert.equal(guest.status, 307);
    const login = new URL(guest.headers.get("Location"), base);
    assert.equal(login.pathname, "/login");
    assert.equal(
      login.searchParams.get("callbackUrl"),
      `/po/${open.publicSlug}`,
    );
    assert.equal((await api(apiPath(open))).status, 401);
    assert.equal((await api(apiPath(open) + "/my-order")).status, 401);
    assert.equal((await api(apiPath(open) + "/orders", null, {})).status, 401);

    const catalog = await api(apiPath(open), first);
    assert.equal(catalog.status, 200);
    assert.equal(catalog.json.data.open, true);
    const catalogPage = await fetch(
      new URL(login.searchParams.get("callbackUrl"), base),
      {
        headers: first.headers,
        redirect: "manual",
      },
    );
    assert.equal(catalogPage.status, 200);
    const catalogHtml = await catalogPage.text();
    assert(
      catalogHtml.includes("Memuat PO"),
      "The catalog response should contain the loading shell.",
    );
    assert(
      catalogHtml.includes("Pesan merch staff"),
      "The catalog response should contain the published PO.",
    );
    assert.deepEqual(catalog.json.data.subsections, [
      { id: open.subsections[0].id, name: "Kreatif" },
    ]);
    const catalogJson = JSON.stringify(catalog.json);
    for (const field of [
      "hrAccessToken",
      "hrWhatsapp",
      "designFileUrl",
      "accountNumber",
    ]) {
      assert(!catalogJson.includes(field), `Buyer catalog exposed ${field}`);
    }
    assert.equal((await api(apiPath(draft), first)).status, 404);
    await prisma.product.create({
      data: { poId: draft.id, name: "Sticker set", price: 15_000 },
    });
    const draftPath = `/api/pos/${draft.id}`;
    const blockedPublish = await api(draftPath + "/publish", owner, {});
    assert.equal(blockedPublish.status, 409);
    assert.deepEqual(blockedPublish.json.error.missingItems, ["subsections"]);
    const fields = {
      name: "Kreatif",
      hrName: "HR Fixture",
      hrWhatsapp: "081234567890",
    };
    assert.equal(
      (await api(draftPath + "/subsections", first, fields)).status,
      403,
    );
    assert.equal(
      (
        await api(draftPath + "/subsections", owner, {
          ...fields,
          hrWhatsapp: "123",
        })
      ).status,
      400,
    );
    const savedBidang = await api(draftPath + "/subsections", owner, fields);
    assert.equal(savedBidang.status, 201);
    const savedBidangPath = `${draftPath}/subsections/${savedBidang.json.data.id}`;
    const editedBidang = await api(
      savedBidangPath,
      owner,
      { name: "Desain" },
      "PATCH",
    );
    assert.equal(editedBidang.status, 200);
    assert.equal(
      (await api(draftPath + "/subsections", owner)).json.data[0].name,
      "Desain",
    );
    assert.equal((await api(draftPath + "/publish", owner, {})).status, 200);
    assert.deepEqual((await api(apiPath(draft), first)).json.data.subsections, [
      { id: savedBidang.json.data.id, name: "Desain" },
    ]);
    for (const po of [closed, expired])
      assert.equal((await api(apiPath(po), first)).json.data.open, false);

    const order = {
      fullName: "Pembeli Fixture",
      subsectionId: open.subsections[0].id,
      package: {
        id: pkg.id,
        options: Object.fromEntries(
          pkg.items.map(({ id, productId }) => [
            id,
            productId === shirt.id ? { Ukuran: "L", Lengan: "Pendek" } : {},
          ]),
        ),
      },
      items: [
        { productId: tumbler.id, quantity: 1, options: { Warna: "Biru" } },
      ],
      totalAmount: 1,
      buyerId: ids.browser,
      status: "PAID",
    };
    const post = (body, po = open) => api(apiPath(po) + "/orders", first, body);
    assert.equal(
      (await post({ ...order, fullName: " " })).json.error.code,
      "INVALID_NAME",
    );
    assert.equal(
      (await post({ ...order, subsectionId: "" })).json.error.code,
      "INVALID_SUBSECTION",
    );
    assert.equal(
      (await post({ ...order, subsectionId: closed.subsections[0].id })).json
        .error.code,
      "INVALID_SUBSECTION",
    );
    assert.equal(
      (await post(order, noBidang)).json.error.code,
      "INVALID_SUBSECTION",
    );
    assert.equal(
      (
        await post({
          ...order,
          package: { id: "missing-package", options: {} },
        })
      ).json.error.code,
      "INVALID_ITEMS",
    );
    assert.equal(
      (await post({ ...order, package: { ...order.package, quantity: 2 } }))
        .json.error.code,
      "INVALID_ITEMS",
    );
    assert.equal(
      (
        await post({
          ...order,
          items: [
            { productId: standaloneProduct.id, quantity: 1, options: {} },
          ],
        })
      ).json.error.code,
      "INVALID_ITEMS",
    );
    assert.equal(
      (
        await post({
          ...order,
          items: [{ ...order.items[0], productId: "missing-product" }],
        })
      ).json.error.code,
      "INVALID_ITEMS",
    );
    assert.equal(
      (await post({ ...order, items: [{ ...order.items[0], options: {} }] }))
        .json.error.code,
      "INVALID_VARIANTS",
    );
    assert.equal(
      (
        await post({
          ...order,
          items: [{ ...order.items[0], options: { Warna: "Tidak tersedia" } }],
        })
      ).json.error.code,
      "INVALID_VARIANTS",
    );
    const shirtLineId = pkg.items.find(
      ({ productId }) => shirt.id === productId,
    ).id;
    assert.equal(
      (
        await post({
          ...order,
          package: {
            ...order.package,
            options: {
              ...order.package.options,
              [shirtLineId]: { Ukuran: "L" },
            },
          },
        })
      ).json.error.code,
      "INVALID_VARIANTS",
    );
    for (const po of [closed, expired]) {
      assert.equal((await post(order, po)).json.error.code, "PO_CLOSED");
    }
    const outsider = await test.login({ userId: ids.outsider });
    await verifyPoCompletion(open, owner, outsider, first, second);
    await verifyPoClosureAndRecap(expired, open, owner, outsider);
    if (proofDirectory) await verifySprintOne(owner, outsider, first, second);

    const [a, b] = await Promise.all([post(order), post(order)]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(a.json.data.id, b.json.data.id);
    assert.equal(a.json.data.totalAmount, 175_000);
    assert.equal(a.json.data.status, "UNPAID");
    const saved = await prisma.order.findUniqueOrThrow({
      where: { id: a.json.data.id },
      include: { items: true, statusHistory: true },
    });
    assert.equal(saved.buyerId, ids.api);
    assert.deepEqual(
      saved.statusHistory.map(({ status }) => status),
      ["UNPAID"],
    );
    assert.equal(saved.items.length, 4);
    assert.equal(
      saved.items.find(({ productId }) => productId === shirt.id).packageId,
      pkg.id,
    );
    assert.deepEqual(
      saved.items.find(({ productId }) => productId === shirt.id)
        .selectedOptions,
      { Ukuran: "L", Lengan: "Pendek" },
    );
    assert.equal(
      (await api(apiPath(open) + "/my-order", first)).json.data.order.id,
      saved.id,
    );
    assert.equal(
      (await api(apiPath(open) + "/my-order", second)).json.data.order,
      null,
    );
    assert.equal(
      (await api(`/api/orders/${saved.id}/payment-proof`, second, {})).status,
      404,
    );
    await verifySizeChanges(saved, open, shirt.id, first, second, owner);
    const onlyStandalone = await post(
      {
        fullName: "Pembeli Fixture",
        subsectionId: standalonePo.subsections[0].id,
        package: null,
        items: [
          { productId: standaloneProduct.id, quantity: 2, options: {} },
          ...["M", "L", "L"].map((Ukuran) => ({
            productId: standaloneShirt.id,
            quantity: 1,
            options: { Ukuran },
          })),
        ],
      },
      standalonePo,
    );
    assert.equal(onlyStandalone.status, 201);
    assert.equal(onlyStandalone.json.data.totalAmount, 295_000);
    const shirtLines = await prisma.orderItem.findMany({
      where: {
        orderId: onlyStandalone.json.data.id,
        productId: standaloneShirt.id,
      },
    });
    assert.deepEqual(
      shirtLines
        .map(({ selectedOptions, quantity }) => [
          selectedOptions.Ukuran,
          quantity,
        ])
        .sort(),
      [
        ["L", 2],
        ["M", 1],
      ],
    );
    if (proofDirectory)
      await verifyPayment(
        onlyStandalone.json.data.id,
        standalonePo.id,
        open.id,
        first,
        second,
        owner,
      );
    const expiredSession = await test.login({ userId: ids.api });
    await prisma.session.update({
      where: { id: expiredSession.session.id },
      data: { expiresAt: new Date(0) },
    });
    assert.equal(
      (
        await fetch(login, {
          headers: expiredSession.headers,
          redirect: "manual",
        })
      ).status,
      200,
      "An expired buyer session must be able to load the Google sign-in page.",
    );
    console.log(
      "API and PostgreSQL passed: access, validation, deadline, price, duplicate race, persisted items/history and ownership.",
    );

    if (process.env.MERCHEE_PLAYWRIGHT_ENTRY) {
      await verifyBrowser(
        process.env.MERCHEE_PLAYWRIGHT_ENTRY,
        second,
        owner,
        open,
        closed,
        noBidang,
      );
    }
  }
} finally {
  if (!fixtureOnly) {
    const assets = await prisma.uploadedAsset.findMany({
      where: { id: { in: [...workflowAssetIds] } },
    });
    for (const asset of assets)
      await unlink(join(proofDirectory, asset.objectKey)).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
    await prisma.uploadedAsset.deleteMany({
      where: { id: { in: [...workflowAssetIds] } },
    });
    for (const orderId of proofOrderIds) {
      const folder = join(proofDirectory, orderId);
      const files = await readdir(folder).catch((error) => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      if (!files) continue;
      for (const name of files) await unlink(join(folder, name));
      await rmdir(folder);
    }
    await prisma.order.deleteMany({ where: { poId: { in: poIds } } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
    await prisma.vendor.deleteMany({
      where: { id: { in: [trackingVendorId, recapVendorId] } },
    });
    await prisma.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
  }
  await prisma.$disconnect();
}
