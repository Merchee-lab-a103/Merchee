import type { Prisma } from "@prisma/client";
import { readObject } from "@/lib/object-storage";
import {
  DP_PROOF_SENT,
  FINAL_PROOF_SENT,
  progressOf,
} from "@/lib/production-progress";
import { prisma } from "@/lib/prisma";
import { summarizeProducts, type WorkflowOrder } from "@/lib/po-workflow";
import { shiftDate } from "@/lib/vendor-directory";
import {
  jakartaDay,
  validDate,
  type Item,
  type Offer,
} from "@/modules/vendor/model";

/**
 * Penghubung sisi PIC dengan portal vendor. `PortalVendorOrder.poRef` diisi id
 * `VendorOrder`, jadi pesanan portal ditemukan lewat `poRef`.
 */

type Tx = Prisma.TransactionClient;

/** "L / Panjang"; kosong untuk barang tanpa varian. */
export const variantLabel = (options: Record<string, string>) =>
  Object.values(options).join(" / ");

const uploadId = (url: string) =>
  /^\/api\/uploads\/([a-f0-9-]{36})$/.exec(url)?.[1];

/**
 * Salin berkas yang diunggah PIC (bukti bayar, desain) ke penyimpanan portal,
 * karena vendor mengunduhnya dari `PortalVendorAsset` (lihat /api/vendor/[...path]).
 * Link lama yang bukan unggahan Merchee dilewati.
 */
export async function copyAsset(tx: Tx, url: string | null | undefined) {
  const id = url ? uploadId(url) : undefined;
  const asset = id && (await tx.uploadedAsset.findUnique({ where: { id } }));
  if (!asset) return null;
  const bytes = await readObject(asset.objectKey);
  await tx.portalVendorAsset.upsert({
    where: { id: asset.id },
    create: {
      id: asset.id,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      bytes,
    },
    update: {},
  });
  return asset.id;
}

/**
 * Kirim pesanan ke portal vendor kalau vendornya punya akun Merchee.
 * Vendor manual dan toko online tidak punya akun, jadi dilewati.
 * Hasilnya `true` kalau pesanan portal dibuat.
 */
export async function sendToPortal(
  tx: Tx,
  input: {
    poId: string;
    vendorOrderId: string;
    vendorUserId: string | null | undefined;
    lines: WorkflowOrder["items"];
    dpAmount: number;
    finalAmount: number;
    /** Bukti DP/bayar penuh: pesanan masuk ke vendor bersama buktinya. */
    dpProofUrl: string;
    picId: string;
  },
) {
  const ownerId = input.vendorUserId;
  if (
    !ownerId ||
    !(await tx.portalVendorProfile.findUnique({
      where: { userId: ownerId },
      select: { userId: true },
    })) ||
    // Pesanan yang pernah ditolak boleh dikirim ulang; yang masih berjalan tidak.
    (await tx.portalVendorOrder.findFirst({
      where: { poRef: input.vendorOrderId, state: { not: "REJECTED" } },
      select: { id: true },
    }))
  )
    return false;
  const [po, pic, quote] = await Promise.all([
    tx.preOrder.findUniqueOrThrow({
      where: { id: input.poId },
      select: { title: true, distributionDate: true },
    }),
    tx.user.findUnique({ where: { id: input.picId }, select: { name: true } }),
    tx.portalVendorQuote.findFirst({
      where: { poId: input.poId, ownerId, state: "SENT" },
      orderBy: { id: "desc" },
    }),
  ]);
  // File desain barang ikut terkirim; vendor mengunduhnya dari rincian pesanan.
  const designs = new Map<string, string | null>();
  for (const line of input.lines)
    if (!designs.has(line.product.id))
      designs.set(
        line.product.id,
        await copyAsset(tx, line.product.designFileUrl),
      );
  const items: Item[] = summarizeProducts(input.lines).flatMap((product) =>
    product.breakdown.map((row) => ({
      name: product.name,
      variant: variantLabel(row.options) || "Tanpa varian",
      qty: row.qty,
      ...(designs.get(product.productId) && {
        designKey: designs.get(product.productId)!,
      }),
    })),
  );
  const today = jakartaDay();
  const now = new Date().toISOString();
  // Tanggal kirim dari penawaran vendor; kalau tidak ada, 4 hari sebelum pembagian
  // (sama dengan filter "Sampai sebelum" di Cari vendor).
  const dueDate =
    [
      (quote?.offer as Offer | null)?.delivery,
      po.distributionDate && shiftDate(jakartaDay(po.distributionDate), -4),
    ].find((date): date is string => validDate(date) && date >= today) ?? today;
  await tx.portalVendorOrder.create({
    data: {
      ownerId,
      poRef: input.vendorOrderId,
      title: po.title,
      requester: pic?.name ?? "Customer Merchee",
      dueDate,
      startDate: today,
      items,
      dpAmount: input.dpAmount,
      finalAmount: input.finalAmount,
      // Pesanan langsung diterima; vendor tinggal mengonfirmasi bukti DP-nya.
      state: "DP",
      dpProofKey: await copyAsset(tx, input.dpProofUrl),
      history: [
        { action: "Pesanan masuk", at: now },
        { action: DP_PROOF_SENT, at: now, requestId: crypto.randomUUID() },
      ],
    },
  });
  return true;
}

/** Kirim bukti pelunasan ke pesanan portal; vendor lalu mengonfirmasinya. */
/** Bukti DP/pelunasan dari PIC masuk ke pesanan portal, dengan entri riwayatnya. */
export async function sendProof(
  tx: Tx,
  portal: { id: string; history: Prisma.JsonValue },
  kind: "dp" | "final",
  proofUrl: string,
) {
  const history = Array.isArray(portal.history) ? portal.history : [];
  const key = await copyAsset(tx, proofUrl);
  await tx.portalVendorOrder.update({
    where: { id: portal.id },
    data: {
      ...(kind === "dp" ? { dpProofKey: key } : { finalProofKey: key }),
      history: [
        ...history,
        {
          action: kind === "dp" ? DP_PROOF_SENT : FINAL_PROOF_SENT,
          at: new Date().toISOString(),
          requestId: crypto.randomUUID(),
        },
      ],
    },
  });
}

/**
 * Pesanan portal untuk satu VendorOrder. Setelah ditolak lalu dikirim ulang ada
 * lebih dari satu; yang masih berjalan didahulukan.
 */
export function pickPortal<T extends { poRef: string; state: string }>(
  portals: T[],
  poRef: string,
) {
  const own = portals.filter((p) => p.poRef === poRef);
  return own.find((p) => p.state !== "REJECTED") ?? own[0];
}

/**
 * VendorOrder PO ini yang memuat barang tersebut dan pesanannya ditolak vendor.
 * Barangnya boleh dicarikan vendor lain walau PO sudah ditutup.
 */
export async function rejectedOrderIds(
  tx: Tx,
  poId: string,
  productId: string,
) {
  const orders = await tx.vendorOrder.findMany({
    where: { poId, sendStatus: "SENT" },
    select: { id: true, itemsSnapshot: true },
  });
  const ids = orders
    .filter((o) => snapshotProductIds(o.itemsSnapshot).includes(productId))
    .map((o) => o.id);
  if (!ids.length) return [];
  const portals = await tx.portalVendorOrder.findMany({
    where: { poRef: { in: ids } },
    select: { poRef: true, state: true },
  });
  return ids.filter((id) => pickPortal(portals, id)?.state === "REJECTED");
}

/** Id barang di snapshot pesanan vendor. */
export function snapshotProductIds(snapshot: Prisma.JsonValue) {
  return Array.isArray(snapshot)
    ? snapshot.flatMap((item) =>
        item &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        typeof item.productId === "string"
          ? [item.productId]
          : [],
      )
    : [];
}

/**
 * Tulis kekurangan barang datang ke pesanan portal tiap vendor, supaya vendor
 * melihatnya dan bisa mengirim susulan.
 */
export async function syncShortages(
  tx: Tx,
  poId: string,
  rows: {
    productId: string;
    name: string;
    options: Record<string, string>;
    promisedQty: number;
    receivedQty: number | null;
  }[],
) {
  const orders = await tx.vendorOrder.findMany({
    where: { poId, sendStatus: "SENT" },
    select: { id: true, itemsSnapshot: true },
  });
  for (const order of orders) {
    const ids = new Set(snapshotProductIds(order.itemsSnapshot));
    const shortages: Item[] = rows.flatMap((row) =>
      ids.has(row.productId) &&
      row.receivedQty !== null &&
      row.receivedQty < row.promisedQty
        ? [
            {
              name: row.name,
              variant: variantLabel(row.options),
              qty: row.promisedQty - row.receivedQty,
            },
          ]
        : [],
    );
    await tx.portalVendorOrder.updateMany({
      where: { poRef: order.id },
      data: { shortages },
    });
  }
}

/**
 * Tahap produksi untuk halaman Pesanan saya pembeli: vendor Merchee yang
 * membuat barang di pesanan ini. Pesanan baru lengkap setelah vendor paling
 * lambat selesai, jadi yang tampil tahap paling awal dan tanggal paling akhir.
 * Null kalau tidak ada vendor Merchee (vendor manual tidak mencatat tahap).
 */
export async function buyerProduction(orderId: string, poId: string) {
  const [items, orders] = await Promise.all([
    prisma.orderItem.findMany({
      where: { orderId },
      select: { productId: true },
    }),
    prisma.vendorOrder.findMany({
      where: { poId, sendStatus: "SENT" },
      select: { id: true, itemsSnapshot: true },
    }),
  ]);
  const mine = new Set(items.map((i) => i.productId));
  const portals = await prisma.portalVendorOrder.findMany({
    where: {
      poRef: {
        in: orders
          .filter((o) =>
            snapshotProductIds(o.itemsSnapshot).some((id) => mine.has(id)),
          )
          .map((o) => o.id),
      },
      state: { not: "REJECTED" },
    },
  });
  if (!portals.length) return null;
  const progress = portals.map(progressOf);
  const slowest = progress.reduce((a, b) => (b.current < a.current ? b : a));
  return {
    /** Null = vendor belum mulai mengerjakan. */
    stage: slowest.current >= 0 ? slowest.stages[slowest.current].label : null,
    step: slowest.current + 1,
    total: slowest.stages.length,
    dueDate: progress
      .map((p) => p.dueDate)
      .sort()
      .at(-1)!,
  };
}

/**
 * Pembayaran ke vendor Merchee yang belum dikonfirmasi vendornya: `dp` untuk DP
 * atau bayar penuh, `final` untuk pelunasan. Selama masih ada, stepper tidak
 * mencentang Bayar vendor atau Produksi, tapi fase berikutnya tetap terbuka.
 */
export async function unconfirmedPayments(poId: string) {
  const orders = await prisma.vendorOrder.findMany({
    where: { poId, sendStatus: "SENT" },
    select: { id: true },
  });
  const portals = orders.length
    ? await prisma.portalVendorOrder.findMany({
        where: { poRef: { in: orders.map((o) => o.id) } },
      })
    : [];
  const progress = orders.flatMap((order) => {
    const portal = pickPortal(portals, order.id);
    return portal && portal.state !== "REJECTED" ? [progressOf(portal)] : [];
  });
  const waiting = ({ status }: { status: string }) =>
    status !== "NONE" && status !== "CONFIRMED";
  return {
    dp: progress.some((p) => waiting(p.dp)),
    final: progress.some((p) => waiting(p.final)),
  };
}
