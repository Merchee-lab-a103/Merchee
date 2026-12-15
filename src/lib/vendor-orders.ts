import { Prisma, type VendorOrder } from "@prisma/client";
import { fail, ok } from "@/lib/api-stub";
import type { VendorBankAccount } from "@/lib/api/types";
import { isRecord } from "@/lib/buyer-variants";
import { lockPo, poCompleted } from "@/lib/po-lifecycle";
import { verifyAsset } from "@/lib/uploaded-assets";
import {
  getWorkflowOrders,
  invalidStage,
  moveOrders,
  summarizeProducts,
  vendorKey,
  vendorOrderId,
} from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";
import { progressOf } from "@/lib/production-progress";
import type { Offer } from "@/modules/vendor/model";
import { pickPortal, sendProof, sendToPortal } from "@/lib/vendor-portal-link";

type VendorItem = {
  productId: string;
  productName: string;
  qty: number;
  costPerPiece: number;
  subtotal: number;
};
type Group = {
  key: string;
  vendorId: string | null;
  vendorName: string;
  vendorSource: string | null;
  paymentScheme: VendorOrder["paymentScheme"];
  account: string | null;
  /** Akun vendor Merchee (portal vendor); null untuk vendor manual. */
  vendorUserId: string | null;
  items: Map<string, VendorItem>;
  lines: Awaited<ReturnType<typeof getWorkflowOrders>>[number]["items"];
};

export function bankDetails(value: unknown): VendorBankAccount | null {
  if (typeof value === "string") {
    const m = value.trim().match(/^(\S+)\s+([\d -]+)\s+a\.n\.\s+(.+)$/i);
    return m
      ? {
          providerCode: m[1],
          accountNumber: m[2].trim(),
          accountName: m[3].trim(),
        }
      : null;
  }
  if (!isRecord(value)) return null;
  const { providerCode, accountNumber, accountName } = value;
  if (
    [providerCode, accountNumber, accountName].some(
      (part) => typeof part !== "string" || !part.trim() || part.length > 120,
    )
  )
    return null;
  return {
    providerCode: (providerCode as string).trim(),
    accountNumber: (accountNumber as string).trim(),
    accountName: (accountName as string).trim(),
  };
}

export async function getVendorOrders(
  tx: Prisma.TransactionClient,
  poId: string,
) {
  const [orders, saved] = await Promise.all([
    getWorkflowOrders(tx, poId),
    tx.vendorOrder.findMany({
      where: { poId },
      orderBy: { id: "asc" },
      include: { review: { select: { id: true } } },
    }),
  ]);
  // Progres dan konfirmasi bayar vendor Merchee dari portalnya.
  const portals = saved.length
    ? await tx.portalVendorOrder.findMany({
        where: { poRef: { in: saved.map((r) => r.id) } },
      })
    : [];
  const groups = new Map<string, Group>();
  let missingAssignment = false;
  for (const line of orders.flatMap(({ items }) => items)) {
    const p = line.product;
    const name = (p.vendor?.name ?? p.vendorName)?.trim();
    if (!name) {
      missingAssignment = true;
      continue;
    }
    const source = p.vendorSource ?? p.vendor?.category ?? null;
    const key = vendorKey(p.vendorId, name, source);
    const kind = source?.trim().toLowerCase();
    const group: Group = groups.get(key) ?? {
      key,
      vendorId: p.vendorId,
      vendorName: name,
      vendorSource: source,
      // Jenis vendor tinggal Vendor Merchee (DP) dan Non-Merchee (pembelian
      // dengan struk). "Konveksi" dari data lama tetap memakai DP.
      paymentScheme:
        kind === "vendor merchee" || kind === "konveksi"
          ? "DP_50"
          : "ONLINE_STORE",
      account: p.vendor?.bankAccount ?? null,
      vendorUserId: p.vendor?.userId ?? null,
      items: new Map(),
      lines: [],
    };
    const item = group.items.get(p.id) ?? {
      productId: p.id,
      productName: p.name,
      qty: 0,
      costPerPiece: p.costPerPiece,
      subtotal: 0,
    };
    item.qty += line.quantity;
    item.subtotal += line.quantity * p.costPerPiece;
    group.items.set(p.id, item);
    group.lines.push(line);
    groups.set(key, group);
  }
  const owners = [...groups.values()].flatMap((g) => g.vendorUserId ?? []);
  const [quotes, profiles] = owners.length
    ? await Promise.all([
        tx.portalVendorQuote.findMany({
          where: { poId, state: "SENT", ownerId: { in: owners } },
          select: { ownerId: true, productId: true, offer: true },
        }),
        tx.portalVendorProfile.findMany({
          where: { userId: { in: owners } },
          select: {
            userId: true,
            provider: true,
            accountNumber: true,
            accountName: true,
            whatsapp: true,
          },
        }),
      ])
    : [[], []];
  // Rekening vendor Merchee diambil dari profil portalnya (yang diisi vendor).
  // Kode portal "Mandiri"/"GoPay" diseragamkan ke kode PIC "MANDIRI"/"GOPAY".
  const portalAccount = (ownerId: string | null) => {
    const profile = profiles.find((p) => p.userId === ownerId);
    return profile
      ? {
          providerCode: profile.provider.toUpperCase(),
          accountNumber: profile.accountNumber,
          accountName: profile.accountName,
        }
      : null;
  };
  /**
   * Penawaran yang dipilih PIC untuk barang itu di Cari vendor. Satu vendor hanya
   * punya satu penawaran aktif per barang, dan memilihnya mengisi vendor barang.
   */
  const selectedOffer = (group: Group, productId: string) =>
    (quotes.find(
      (q) => q.ownerId === group.vendorUserId && q.productId === productId,
    )?.offer ?? null) as Offer | null;
  /** Persen DP barang dari penawarannya. Kosong/0% = vendor tidak menentukan: 50%. */
  const itemDp = (group: Group, item: VendorItem) =>
    Math.min(Number(selectedOffer(group, item.productId)?.dp) || 50, 100);
  /** DP vendor = jumlah DP tiap barang (subtotal × persen DP barang itu). */
  const quoteDp = (group: Group, items: VendorItem[]) =>
    items.reduce(
      (sum, item) => sum + (item.subtotal * itemDp(group, item)) / 100,
      0,
    );
  /**
   * Rincian DP per barang untuk "Lihat hitungan". Hanya kalau persen DP barangnya
   * berbeda dan jumlahnya sama dengan DP yang dibayar.
   */
  const dpBreakdown = (group: Group, items: VendorItem[], payNow: number) => {
    const rows = items.map((item) => {
      const percent = itemDp(group, item);
      return {
        productName: item.productName,
        subtotal: item.subtotal,
        percent,
        amount: (item.subtotal * percent) / 100,
      };
    });
    const mixed = new Set(rows.map((row) => row.percent)).size > 1;
    const sum = Math.ceil(rows.reduce((total, row) => total + row.amount, 0));
    return mixed && sum === payNow ? rows : null;
  };
  /**
   * Barang yang dipesan di bawah minimal order di penawaran vendor Merchee yang
   * dipilih. Hanya peringatan: PIC bisa sudah sepakat lewat chat.
   */
  const belowMinimum = (group: Group, items: VendorItem[]) =>
    items.flatMap((item) => {
      const tiers = selectedOffer(group, item.productId)?.tiers;
      if (!tiers?.length) return [];
      const minimum = Math.min(...tiers.map((t) => t.minimum));
      return item.qty < minimum
        ? [{ productName: item.productName, qty: item.qty, minimum }]
        : [];
    });
  const result = [...groups.values()]
    .map((group) => {
      const legacy = saved.filter(
        (record) =>
          !record.vendorKey &&
          (group.vendorId
            ? record.vendorId === group.vendorId
            : !record.vendorId &&
              record.vendorName.trim().toLowerCase() ===
                group.vendorName.toLowerCase() &&
              [...groups.values()].filter(
                (other) =>
                  !other.vendorId &&
                  other.vendorName.toLowerCase() ===
                    group.vendorName.toLowerCase(),
              ).length === 1),
      );
      const record =
        saved.find((row) => row.vendorKey === group.key) ??
        (legacy.length === 1 ? legacy[0] : undefined);
      const items = Array.isArray(record?.itemsSnapshot)
        ? (record.itemsSnapshot as unknown as VendorItem[])
        : [...group.items.values()];
      const totalCost = record?.itemsSnapshot
        ? record.totalCost
        : items.reduce((sum, item) => sum + item.subtotal, 0);
      const sent = record?.sendStatus === "SENT";
      const portal =
        record && sent ? pickPortal(portals, record.id) : undefined;
      const progress = portal ? progressOf(portal) : null;
      const paymentStatus = record?.paymentStatus ?? "UNPAID";
      const offerDp = Math.ceil(quoteDp(group, items));
      const paymentScheme = sent
        ? record.paymentScheme
        : group.paymentScheme === "DP_50" &&
            totalCost > 0 &&
            offerDp >= totalCost
          ? "FULL"
          : group.paymentScheme;
      const payNowAmount =
        paymentScheme !== "DP_50"
          ? totalCost
          : sent
            ? record.dpAmount || Math.ceil(totalCost / 2)
            : offerDp;
      return {
        group,
        record,
        view: {
          id: record?.id ?? vendorOrderId(poId, group.key),
          vendorName: group.vendorName,
          vendorSource: group.vendorSource,
          paymentScheme,
          sendStatus: record?.sendStatus ?? "NOT_SENT",
          sentAt: record?.sentAt ?? null,
          paymentStatus,
          /**
           * Form bayar DP/penuh terbuka: belum dikirim (pesanan ikut terkirim
           * bersama buktinya), belum dibayar, atau vendor bilang belum masuk.
           */
          payable:
            paymentScheme !== "ONLINE_STORE" &&
            (!sent ||
              paymentStatus === "UNPAID" ||
              progress?.dp.status === "NOT_RECEIVED"),
          progress,
          bankAccount: bankDetails(
            record?.bankAccountDetails ??
              record?.bankAccount ??
              portalAccount(group.vendorUserId) ??
              group.account,
          ),
          items,
          totalCost,
          payNowAmount,
          /**
           * Persen DP untuk label "DP {n}%"; 100 hanya untuk bayar penuh. Barang
           * dengan persen DP berbeda menghasilkan persen gabungan, mis. 37%.
           */
          dpPercent:
            paymentScheme === "DP_50" && totalCost > 0
              ? Math.min(99, Math.round((payNowAmount / totalCost) * 100))
              : 100,
          dpBreakdown:
            paymentScheme === "DP_50"
              ? dpBreakdown(group, items, payNowAmount)
              : null,
          vendorAccount: Boolean(group.vendorUserId),
          /** WhatsApp untuk "Chat vendor": data vendor, lalu profil portalnya. */
          whatsapp:
            group.lines[0]?.product.vendor?.whatsapp ??
            profiles.find((p) => p.userId === group.vendorUserId)?.whatsapp ??
            null,
          belowMinimum: belowMinimum(group, items),
          proofUrl: record?.dpProofUrl ?? null,
          finalProofUrl: record?.finalProofUrl ?? null,
          /** PIC sudah memberi ulasan untuk vendor ini. */
          reviewed: Boolean(record?.review),
        },
      };
    })
    .sort(
      (a, b) =>
        a.view.vendorName.localeCompare(b.view.vendorName, "id") ||
        a.view.id.localeCompare(b.view.id),
    );
  return { result, missingAssignment };
}

export const allSent = ({
  result,
  missingAssignment,
}: Awaited<ReturnType<typeof getVendorOrders>>) =>
  !missingAssignment &&
  result.length > 0 &&
  result.every(({ view }) => view.sendStatus === "SENT");

/**
 * Semua vendor sudah dibayar (DP/penuh/struk toko): Produksi terbuka. Vendor
 * yang bilang DP-nya belum masuk tidak dihitung dibayar.
 */
export const allPaid = (data: Awaited<ReturnType<typeof getVendorOrders>>) =>
  allSent(data) &&
  data.result.every(
    ({ view }) =>
      view.paymentStatus !== "UNPAID" &&
      view.progress?.dp.status !== "NOT_RECEIVED",
  );

/**
 * Pesanan vendor yang sudah dikirim tapi belum lunas. Memblokir "Selesaikan PO",
 * karena setelah selesai PIC tidak bisa lagi membayar vendor.
 */
export const unpaidVendors = (
  data: Awaited<ReturnType<typeof getVendorOrders>>,
) =>
  data.result
    .map(({ view }) => view)
    .filter(
      (view) => view.sendStatus === "SENT" && view.paymentStatus !== "PAID",
    );

/**
 * Semua vendor selesai dibayar di langkah 4: Produksi terbuka dan produksi
 * tercatat mulai, jadi pembeli pindah ke Diproduksi.
 */
async function openProduction(
  tx: Prisma.TransactionClient,
  poId: string,
  data: Awaited<ReturnType<typeof getVendorOrders>>,
) {
  if (!allPaid(data)) return;
  await tx.preOrder.updateMany({
    where: { id: poId, currentStep: { lt: 4 } },
    data: { currentStep: 4 },
  });
  const now = new Date();
  const started = await tx.preOrder.updateMany({
    where: { id: poId, productionStartedAt: null },
    data: { productionStartedAt: now },
  });
  if (started.count)
    await moveOrders(
      tx,
      poId,
      ["PAID", "SENT_TO_VENDOR"],
      "IN_PRODUCTION",
      now,
    );
}

const missing = () => fail("Pesanan vendor tidak ditemukan.", 404, "NOT_FOUND");

type VendorMatch = Awaited<
  ReturnType<typeof getVendorOrders>
>["result"][number];

/**
 * Simpan pesanan vendor sebagai terkirim, bersama buktinya: struk toko online,
 * atau bukti DP/bayar penuh vendor. Vendor Merchee menerima pesanan sekaligus
 * bukti DP di portalnya, lalu hanya mengonfirmasi buktinya (tanpa terima/tolak
 * pesanan). Hasilnya response gagal, atau status bayar yang tersimpan.
 */
async function sendWithProof(
  tx: Prisma.TransactionClient,
  poId: string,
  ownerId: string,
  data: Awaited<ReturnType<typeof getVendorOrders>>,
  { group, view, record }: VendorMatch,
  proofUrl: string,
  bank: VendorBankAccount | null,
) {
  const store = view.paymentScheme === "ONLINE_STORE";
  if (view.items.some((item) => item.costPerPiece <= 0))
    return fail(
      "Lengkapi modal per pcs tiap barang dulu.",
      409,
      "VENDOR_ORDER_INCOMPLETE",
    );
  if (view.totalCost > 2147483647)
    return fail("Total biaya vendor terlalu besar.");
  // Tenggat pesanan di portal vendor dihitung dari tanggal pembagian; tanpa
  // tanggal, tenggatnya bisa jatuh ke hari ini.
  if (!store && group.vendorUserId) {
    const { distributionDate } = await tx.preOrder.findUniqueOrThrow({
      where: { id: poId },
      select: { distributionDate: true },
    });
    if (!distributionDate)
      return fail(
        "Isi tanggal pembagian dulu di Atur PO.",
        409,
        "VENDOR_ORDER_INCOMPLETE",
      );
  }
  const now = new Date();
  const id = record?.id ?? view.id;
  const portal =
    !store &&
    (await sendToPortal(tx, {
      poId,
      vendorOrderId: id,
      vendorUserId: group.vendorUserId,
      lines: group.lines,
      // Bayar penuh ke vendor Merchee = "DP" 100%, tanpa pelunasan.
      dpAmount: view.payNowAmount,
      finalAmount: view.totalCost - view.payNowAmount,
      dpProofUrl: proofUrl,
      picId: ownerId,
    }));
  // Toko online dan bayar penuh vendor manual langsung Lunas; DP ke vendor mana
  // pun = DP_PAID, dan vendor Merchee Lunas setelah mengonfirmasi buktinya.
  const paymentStatus =
    store || (view.paymentScheme === "FULL" && !portal)
      ? ("PAID" as const)
      : ("DP_PAID" as const);
  const payload = {
    vendorId: group.vendorId,
    vendorName: view.vendorName,
    vendorKey: group.key,
    vendorType:
      view.paymentScheme === "DP_50"
        ? ("MAIN_VENDOR" as const)
        : view.paymentScheme === "FULL"
          ? ("OTHER_VENDOR" as const)
          : ("ONLINE_STORE" as const),
    paymentScheme: view.paymentScheme,
    totalCost: view.totalCost,
    dpAmount: view.paymentScheme === "DP_50" ? view.payNowAmount : 0,
    itemsSnapshot: view.items,
    bankAccountDetails: bank ?? Prisma.DbNull,
    dpProofUrl: proofUrl,
    finalProofUrl: null,
    sentAt: now,
    sendStatus: "SENT" as const,
    paymentStatus,
  };
  if (record) await tx.vendorOrder.update({ where: { id }, data: payload });
  else await tx.vendorOrder.create({ data: { id, poId, ...payload } });
  view.sendStatus = "SENT";
  view.sentAt = now;
  view.paymentStatus = paymentStatus;
  if (allSent(data))
    await moveOrders(tx, poId, ["PAID"], "SENT_TO_VENDOR", now);
  await openProduction(tx, poId, data);
  return paymentStatus;
}

/**
 * Catat pembelian toko online bersama struknya. Vendor dikirimi pesanan lewat
 * `payVendorDp`, karena pesanan dan bukti DP-nya terkirim bersamaan.
 */
export async function sendVendor(
  poId: string,
  vendorId: string,
  ownerId: string,
  body: unknown,
) {
  if (!isRecord(body) || typeof body.proofUrl !== "string")
    return fail("Unggah struk pembelian dulu.");
  const { proofUrl } = body;
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId, true);
    if (!po) return missing();
    if (po.status === "COMPLETED") return poCompleted();
    if (po.status !== "CLOSED") return invalidStage();
    const data = await getVendorOrders(tx, poId);
    const match = data.result.find(({ view }) => view.id === vendorId);
    if (!match) return missing();
    const { view } = match;
    if (view.paymentScheme !== "ONLINE_STORE") return invalidStage();
    if (view.sendStatus === "SENT") {
      if (view.proofUrl !== proofUrl) return invalidStage();
      return ok({ allVendorsSent: allSent(data), sentAt: view.sentAt });
    }
    if (!(await verifyAsset(tx, proofUrl, ownerId, poId, "VENDOR_PROOF")))
      return fail(
        "Unggah struk pembelian dulu.",
        409,
        "VENDOR_ORDER_INCOMPLETE",
      );
    const sent = await sendWithProof(
      tx,
      poId,
      ownerId,
      data,
      match,
      proofUrl,
      null,
    );
    if (sent instanceof Response) return sent;
    return ok({ allVendorsSent: allSent(data), sentAt: view.sentAt });
  });
}

/**
 * Kirim pesanan ke vendor bersama bukti DP (atau bayar penuh). Kalau vendor
 * Merchee bilang buktinya belum masuk, PIC mengunggah bukti baru di sini;
 * pesanannya tetap tersimpan di kedua sisi.
 */
export async function payVendorDp(
  poId: string,
  vendorOrderId: string,
  ownerId: string,
  body: unknown,
) {
  if (!isRecord(body) || typeof body.proofUrl !== "string")
    return fail("Bukti bayar wajib diisi.");
  const { proofUrl } = body;
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId, true);
    if (!po) return missing();
    if (po.status === "COMPLETED") return poCompleted();
    if (po.status !== "CLOSED") return invalidStage();
    const data = await getVendorOrders(tx, poId);
    const match = data.result.find(({ view }) => view.id === vendorOrderId);
    if (!match) return missing();
    const { view, record } = match;
    if (record?.dpProofUrl === proofUrl && view.paymentStatus !== "UNPAID")
      return ok({ vendorOrderId, paymentStatus: view.paymentStatus });
    if (!view.payable) return invalidStage();
    // Rekening hanya untuk vendor Merchee, dari profil portalnya. Vendor
    // non-Merchee dibayar di luar Merchee, jadi cukup buktinya.
    const bank = view.vendorAccount ? view.bankAccount : null;
    if (
      (view.vendorAccount && !bank) ||
      !(await verifyAsset(tx, proofUrl, ownerId, poId, "VENDOR_PROOF"))
    )
      return fail(
        view.vendorAccount
          ? "Lengkapi rekening dan bukti pembayaran vendor."
          : "Unggah bukti pembayaran vendor dulu.",
        409,
        "VENDOR_ORDER_INCOMPLETE",
      );
    if (view.sendStatus !== "SENT") {
      const sent = await sendWithProof(
        tx,
        poId,
        ownerId,
        data,
        match,
        proofUrl,
        bank,
      );
      if (sent instanceof Response) return sent;
      return ok({ vendorOrderId, paymentStatus: sent, paidAt: new Date() });
    }
    if (!record) return missing();
    const portals = await tx.portalVendorOrder.findMany({
      where: { poRef: record.id },
      select: { id: true, poRef: true, state: true, history: true },
    });
    const portal = pickPortal(portals, record.id);
    if (portal) await sendProof(tx, portal, "dp", proofUrl);
    const paymentStatus =
      view.paymentScheme === "FULL" && !portal
        ? ("PAID" as const)
        : ("DP_PAID" as const);
    await tx.vendorOrder.update({
      where: { id: record.id },
      data: {
        dpProofUrl: proofUrl,
        ...(bank && { bankAccountDetails: bank }),
        paymentStatus,
      },
    });
    view.paymentStatus = paymentStatus;
    // Bukti baru setelah "belum masuk": vendor kembali menunggu konfirmasi, jadi
    // Produksi bisa terbuka kalau vendor lain sudah beres.
    if (view.progress?.dp.status === "NOT_RECEIVED")
      view.progress.dp = { status: "PENDING", at: new Date().toISOString() };
    await openProduction(tx, poId, data);
    return ok({ vendorOrderId, paymentStatus, paidAt: new Date() });
  });
}

/**
 * Vendor diganti dari Cari vendor setelah menolak: pesanan yang ditolak dihapus,
 * supaya barang sisanya bisa dikirim ulang dari Rekap.
 */
export async function dropRejected(
  tx: Prisma.TransactionClient,
  ids: string[],
) {
  if (ids.length)
    await tx.vendorOrder.deleteMany({
      where: { id: { in: ids }, sendStatus: "SENT", paymentStatus: "UNPAID" },
    });
}

export async function payVendor(
  poId: string,
  vendorOrderId: string,
  ownerId: string,
  body: unknown,
) {
  if (!isRecord(body) || typeof body.finalProofUrl !== "string")
    return fail("Bukti pelunasan wajib diisi.");
  const { finalProofUrl } = body;
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId, true);
    if (!po) return missing();
    if (po.status === "COMPLETED") return poCompleted();
    if (po.status !== "CLOSED") return invalidStage();
    const record = await tx.vendorOrder.findUnique({
      where: { id: vendorOrderId, poId },
    });
    if (!record) return missing();
    // Vendor berakun Merchee: Lunas setelah vendor mengonfirmasi di portalnya.
    const portal = pickPortal(
      await tx.portalVendorOrder.findMany({
        where: { poRef: record.id },
        select: { id: true, poRef: true, state: true, history: true },
      }),
      record.id,
    );
    if (record.finalProofUrl === finalProofUrl)
      return ok({
        vendorOrderId,
        paymentStatus: record.paymentStatus,
        finalProofUrl,
      });
    if (
      record.sendStatus !== "SENT" ||
      record.paymentStatus !== "DP_PAID" ||
      record.paymentScheme !== "DP_50" ||
      portal?.state === "DONE"
    )
      return invalidStage();
    if (!(await verifyAsset(tx, finalProofUrl, ownerId, poId, "VENDOR_PROOF")))
      return fail("Bukti pelunasan tidak valid.");
    if (portal) await sendProof(tx, portal, "final", finalProofUrl);
    const paymentStatus = portal ? "DP_PAID" : "PAID";
    await tx.vendorOrder.update({
      where: { id: vendorOrderId },
      data: { finalProofUrl, paymentStatus },
    });
    return ok({ vendorOrderId, paymentStatus, finalProofUrl });
  });
}

/** Vendor yang bisa diulas saat PO diselesaikan: sudah dikirim, bukan toko online. */
export const reviewable = (view: {
  paymentScheme: string;
  sendStatus: string;
}) => view.paymentScheme !== "ONLINE_STORE" && view.sendStatus === "SENT";

/**
 * Bintang dan ulasan singkat PIC untuk satu vendor, diisi saat PO diselesaikan atau
 * sesudahnya. Kirim ulang menimpa ulasan sebelumnya.
 */
export async function reviewVendor(
  poId: string,
  vendorOrderId: string,
  body: unknown,
) {
  if (!isRecord(body)) return fail("Data ulasan tidak valid.");
  const { stars, review } = body;
  if (
    typeof stars !== "number" ||
    !Number.isInteger(stars) ||
    stars < 1 ||
    stars > 5
  )
    return fail("Bintang harus 1 sampai 5.");
  if (review !== undefined && review !== null && typeof review !== "string")
    return fail("Ulasan tidak valid.");
  const text = review?.trim() || null;
  if (text && text.length > 500) return fail("Ulasan maksimal 500 karakter.");
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId);
    if (!po) return missing();
    // Saat menyelesaikan PO, atau nanti setelah Selesai kalau tadi dilewati.
    if (po.status !== "CLOSED" && po.status !== "COMPLETED")
      return invalidStage();
    const { result } = await getVendorOrders(tx, poId);
    const match = result.find(({ view }) => view.id === vendorOrderId);
    if (!match?.record) return missing();
    if (!reviewable(match.view)) return invalidStage();
    const saved = await tx.vendorReview.upsert({
      where: { vendorOrderId },
      create: { vendorOrderId, stars, review: text },
      update: { stars, review: text },
    });
    return ok({ vendorOrderId, stars: saved.stars, review: saved.review }, 201);
  });
}

export function vendorSpec(group: Group) {
  return summarizeProducts(group.lines);
}
