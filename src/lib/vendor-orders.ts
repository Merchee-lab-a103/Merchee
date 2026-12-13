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
import {
  hasShortage,
  pickPortal,
  sendProof,
  sendToPortal,
  snapshotProductIds,
} from "@/lib/vendor-portal-link";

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
  // Jawaban vendor Merchee (terima/tolak) dan status bayarnya dari portal.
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
      paymentScheme:
        kind === "toko online"
          ? "ONLINE_STORE"
          : kind === "vendor merchee" || kind === "konveksi"
            ? "DP_50"
            : "FULL",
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
  // Persen DP dari penawaran vendor Merchee yang dipilih di Cari vendor.
  // Kosong/0% = vendor tidak menentukan, jadi tetap 50%; 100% = bayar penuh.
  const owners = [...groups.values()].flatMap((g) => g.vendorUserId ?? []);
  const [quotes, profiles] = owners.length
    ? await Promise.all([
        tx.portalVendorQuote.findMany({
          where: { poId, state: "SENT", ownerId: { in: owners } },
          select: { ownerId: true, offer: true },
        }),
        tx.portalVendorProfile.findMany({
          where: { userId: { in: owners } },
          select: {
            userId: true,
            provider: true,
            accountNumber: true,
            accountName: true,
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
  const quoteDp = (ownerId: string | null) =>
    Math.max(
      0,
      ...quotes
        .filter((q) => q.ownerId === ownerId)
        .map((q) => Number((q.offer as { dp?: unknown } | null)?.dp) || 0),
    );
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
      // Vendor manual dianggap setuju lewat chat, jadi langsung bisa dibayar.
      const vendorStatus = !sent
        ? ("NOT_SENT" as const)
        : portal?.state === "NEW"
          ? ("WAITING" as const)
          : portal?.state === "REJECTED"
            ? ("REJECTED" as const)
            : ("ACCEPTED" as const);
      const paymentStatus = record?.paymentStatus ?? "UNPAID";
      const offerDp =
        group.paymentScheme === "DP_50" ? quoteDp(group.vendorUserId) : 0;
      const paymentScheme = sent
        ? record.paymentScheme
        : offerDp >= 100
          ? "FULL"
          : group.paymentScheme;
      const payNowAmount =
        paymentScheme !== "DP_50"
          ? totalCost
          : sent
            ? record.dpAmount || Math.ceil(totalCost / 2)
            : Math.ceil((totalCost * (offerDp || 50)) / 100);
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
          vendorStatus,
          /** Form bayar DP/penuh terbuka: diterima vendor dan belum dibayar (atau vendor bilang belum masuk). */
          payable:
            paymentScheme !== "ONLINE_STORE" &&
            vendorStatus === "ACCEPTED" &&
            (paymentStatus === "UNPAID" ||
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
          /** Persen DP untuk label "DP {n}%"; 100 untuk bayar penuh. */
          dpPercent:
            paymentScheme === "DP_50" && totalCost > 0
              ? Math.round((payNowAmount / totalCost) * 100)
              : 100,
          vendorAccount: Boolean(group.vendorUserId),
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

/** Semua vendor sudah dibayar (DP/penuh/struk toko): Produksi terbuka. */
export const allPaid = (data: Awaited<ReturnType<typeof getVendorOrders>>) =>
  allSent(data) &&
  data.result.every(({ view }) => view.paymentStatus !== "UNPAID");

/**
 * Pesanan vendor yang sudah dikirim (belum ditolak) tapi belum lunas. Memblokir
 * "Selesaikan PO", karena setelah selesai PIC tidak bisa lagi membayar vendor.
 */
export const unpaidVendors = (
  data: Awaited<ReturnType<typeof getVendorOrders>>,
) =>
  data.result
    .map(({ view }) => view)
    .filter(
      (view) =>
        view.sendStatus === "SENT" &&
        view.vendorStatus !== "REJECTED" &&
        view.paymentStatus !== "PAID",
    );

async function openProduction(
  tx: Prisma.TransactionClient,
  poId: string,
  data: Awaited<ReturnType<typeof getVendorOrders>>,
) {
  if (allPaid(data))
    await tx.preOrder.updateMany({
      where: { id: poId, currentStep: { lt: 4 } },
      data: { currentStep: 4 },
    });
}

const verifyBank = (
  view: Awaited<ReturnType<typeof getVendorOrders>>["result"][number]["view"],
  body: Record<string, unknown>,
) =>
  // Vendor Merchee: rekening dari profil portalnya, bukan isian PIC.
  (view.vendorAccount && view.bankAccount) ||
  bankDetails(body.bankAccount) ||
  view.bankAccount;

const missing = () => fail("Pesanan vendor tidak ditemukan.", 404, "NOT_FOUND");

/**
 * Kirim pesanan ke vendor dari halaman Rekap, tanpa bukti bayar: PIC baru bayar
 * setelah vendor menerima (vendor Merchee) atau sepakat lewat chat (vendor manual).
 * Toko online tidak dikirim, melainkan dicatat pembeliannya dengan struk.
 */
export async function sendVendor(
  poId: string,
  vendorId: string,
  ownerId: string,
  body: unknown,
) {
  if (body !== undefined && body !== null && !isRecord(body))
    return fail("Data kiriman tidak valid.");
  const input = isRecord(body) ? body : {};
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId, true);
    if (!po) return missing();
    if (po.status === "COMPLETED") return poCompleted();
    if (po.status !== "CLOSED") return invalidStage();
    const data = await getVendorOrders(tx, poId);
    const match = data.result.find(({ view }) => view.id === vendorId);
    if (!match) return missing();
    const { group, view, record } = match;
    const store = view.paymentScheme === "ONLINE_STORE";
    const proofUrl = store ? input.proofUrl : null;
    if (view.sendStatus === "SENT") {
      if (store && view.proofUrl !== proofUrl) return invalidStage();
      return ok({ allVendorsSent: allSent(data), sentAt: view.sentAt });
    }
    const bank = store ? null : verifyBank(view, input);
    if (
      (store &&
        (typeof proofUrl !== "string" ||
          !(await verifyAsset(tx, proofUrl, ownerId, poId, "VENDOR_PROOF")))) ||
      view.items.some((item) => item.costPerPiece <= 0)
    )
      return fail(
        store
          ? "Unggah struk pembelian dulu."
          : "Lengkapi modal per pcs tiap barang dulu.",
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
      dpProofUrl: store ? (proofUrl as string) : null,
      finalProofUrl: null,
      sentAt: now,
      sendStatus: "SENT" as const,
      paymentStatus: store ? ("PAID" as const) : ("UNPAID" as const),
    };
    const id = record?.id ?? vendorId;
    if (record) await tx.vendorOrder.update({ where: { id }, data: payload });
    else await tx.vendorOrder.create({ data: { id, poId, ...payload } });
    if (!store)
      await sendToPortal(tx, {
        poId,
        vendorOrderId: id,
        vendorUserId: group.vendorUserId,
        lines: group.lines,
        // Bayar penuh ke vendor Merchee = "DP" 100%, tanpa pelunasan.
        dpAmount: view.payNowAmount,
        finalAmount: view.totalCost - view.payNowAmount,
        picId: ownerId,
      });
    view.sendStatus = "SENT";
    view.paymentStatus = payload.paymentStatus;
    const allVendorsSent = allSent(data);
    if (allVendorsSent)
      await moveOrders(tx, poId, ["PAID"], "SENT_TO_VENDOR", now);
    await openProduction(tx, poId, data);
    return ok({ allVendorsSent, sentAt: now });
  });
}

/**
 * Bayar DP (atau bayar penuh) setelah vendor menerima pesanan. Vendor Merchee
 * mengonfirmasi di portalnya; kalau dibilang belum masuk, PIC bisa kirim ulang.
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
    if (!match?.record) return missing();
    const { view, record } = match;
    if (record.dpProofUrl === proofUrl && view.paymentStatus !== "UNPAID")
      return ok({ vendorOrderId, paymentStatus: view.paymentStatus });
    if (view.vendorStatus === "WAITING")
      return fail(
        `Tunggu ${view.vendorName} menerima pesanan dulu.`,
        409,
        "VENDOR_NOT_ACCEPTED",
      );
    if (!view.payable) return invalidStage();
    const bank = verifyBank(view, body);
    if (
      !bank ||
      !(await verifyAsset(tx, proofUrl, ownerId, poId, "VENDOR_PROOF"))
    )
      return fail(
        "Lengkapi rekening dan bukti pembayaran vendor.",
        409,
        "VENDOR_ORDER_INCOMPLETE",
      );
    const portals = await tx.portalVendorOrder.findMany({
      where: { poRef: record.id },
      select: { id: true, poRef: true, state: true, history: true },
    });
    const portal = pickPortal(portals, record.id);
    if (portal) await sendProof(tx, portal, "dp", proofUrl);
    // DP ke vendor mana pun = DP_PAID; bayar penuh vendor manual langsung Lunas,
    // vendor Merchee Lunas setelah vendor mengonfirmasi.
    const paymentStatus =
      view.paymentScheme === "FULL" && !portal
        ? ("PAID" as const)
        : ("DP_PAID" as const);
    await tx.vendorOrder.update({
      where: { id: record.id },
      data: {
        dpProofUrl: proofUrl,
        bankAccountDetails: bank,
        paymentStatus,
      },
    });
    view.paymentStatus = paymentStatus;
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
      portal?.state === "REJECTED" ||
      portal?.state === "DONE"
    )
      return invalidStage();
    if (!(await verifyAsset(tx, finalProofUrl, ownerId, poId, "VENDOR_PROOF")))
      return fail("Bukti pelunasan tidak valid.");
    if (await hasShortage(tx, poId, snapshotProductIds(record.itemsSnapshot)))
      return fail(
        "Pelunasan bisa dibayar setelah kekurangan barang beres.",
        409,
        "SHORTAGE_PENDING",
      );
    if (portal) await sendProof(tx, portal, "final", finalProofUrl);
    const paymentStatus = portal ? "DP_PAID" : "PAID";
    await tx.vendorOrder.update({
      where: { id: vendorOrderId },
      data: { finalProofUrl, paymentStatus },
    });
    return ok({ vendorOrderId, paymentStatus, finalProofUrl });
  });
}

/** Vendor yang bisa diulas saat PO diselesaikan: sudah dikirim dan diterima, bukan toko online. */
export const reviewable = (view: {
  paymentScheme: string;
  vendorStatus: string;
}) => view.paymentScheme !== "ONLINE_STORE" && view.vendorStatus === "ACCEPTED";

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
