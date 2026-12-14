import type { Prisma } from "@prisma/client";
import { fail, ok } from "@/lib/api-stub";
import { isRecord } from "@/lib/buyer-variants";
import { lockPo, poCompleted } from "@/lib/po-lifecycle";
import {
  getWorkflowOrders,
  invalidStage,
  moveOrders,
  optionsOf,
  variantKey,
} from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";
import { allSent, getVendorOrders } from "@/lib/vendor-orders";
import { queueBuyerStatus } from "@/lib/buyer-notifications";
import { syncShortages } from "@/lib/vendor-portal-link";
import { jakartaDay, validDate } from "@/modules/vendor/model";

export async function arrivalChecklist(
  tx: Prisma.TransactionClient,
  poId: string,
) {
  const [orders, records, subsections] = await Promise.all([
    getWorkflowOrders(tx, poId),
    tx.arrivalRecord.findMany({
      where: { poId },
      orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
    }),
    tx.subsection.findMany({
      where: { poId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const names = new Map(subsections.map((s) => [s.id, s.name]));
  const rows = new Map<
    string,
    {
      productId: string;
      name: string;
      variantKey: string;
      options: Record<string, string>;
      /** Jenis varian barang (urutan pilihan) untuk tabel di pop-up. */
      variants: { typeName: string; options: string[] }[];
      promisedQty: number;
      demand: Map<string, number>;
    }
  >();
  for (const order of orders) {
    for (const item of order.items) {
      const code = variantKey(item.selectedOptions);
      const key = JSON.stringify([item.productId, code]);
      const row = rows.get(key) ?? {
        productId: item.productId,
        name: item.product.name,
        variantKey: code,
        options: optionsOf(item.selectedOptions),
        variants: item.product.variants.map(({ typeName, options }) => ({
          typeName,
          options,
        })),
        promisedQty: 0,
        demand: new Map(),
      };
      row.promisedQty += item.quantity;
      if (order.subsectionId && names.has(order.subsectionId))
        row.demand.set(
          order.subsectionId,
          (row.demand.get(order.subsectionId) ?? 0) + item.quantity,
        );
      rows.set(key, row);
    }
  }
  return [...rows.values()].map(({ demand, ...row }) => {
    const legacy = Object.values(row.options).join(" / ");
    const record =
      records.find(
        (r) => r.productId === row.productId && r.variantKey === row.variantKey,
      ) ??
      records.find(
        (r) =>
          r.productId === row.productId &&
          (legacy ? r.variantKey === legacy : !r.variantKey),
      );
    return {
      ...row,
      receivedQty: record?.receivedQty ?? null,
      recordedAt: record?.recordedAt ?? null,
      shortages: Array.isArray(record?.shortages)
        ? (record.shortages as unknown as Allocation[])
        : [],
      subsections: [...demand].map(([id, orderedQty]) => ({
        id,
        name: names.get(id)!,
        orderedQty,
      })),
    };
  });
}

type Allocation = { subsectionId: string; missingQty: number; note?: string };

/**
 * Mulai produksi tanpa tanggal perkiraan: pembeli pindah ke Diproduksi.
 * Produksi biasanya tercatat mulai saat semua vendor selesai dibayar; ini
 * cadangan saat barang dicatat datang tapi produksi belum tercatat mulai.
 * Hasilnya waktu mulai, atau null kalau PO belum bisa masuk produksi.
 */
export async function beginProduction(
  tx: Prisma.TransactionClient,
  poId: string,
) {
  const po = await lockPo(tx, poId, true);
  if (po?.status !== "CLOSED") return null;
  const { productionStartedAt } = await tx.preOrder.findUniqueOrThrow({
    where: { id: poId },
    select: { productionStartedAt: true },
  });
  if (productionStartedAt) return productionStartedAt;
  if (!allSent(await getVendorOrders(tx, poId))) return null;
  const now = new Date();
  await tx.preOrder.update({
    where: { id: poId },
    data: { productionStartedAt: now },
  });
  await moveOrders(tx, poId, ["PAID", "SENT_TO_VENDOR"], "IN_PRODUCTION", now);
  return now;
}

export async function startProduction(poId: string, body: unknown) {
  if (!isRecord(body)) return fail("Data produksi tidak valid.");
  const value = body.estimatedArrivalDate;
  const date =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T00:00:00Z`)
      : null;
  if (
    value != null &&
    (!date ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== value)
  )
    return fail("Tanggal perkiraan tiba tidak valid.");
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId, true);
    if (!po || po.status !== "CLOSED")
      return po?.status === "COMPLETED" ? poCompleted() : invalidStage();
    const saved = await tx.preOrder.findUniqueOrThrow({ where: { id: poId } });
    if (saved.productionStartedAt) {
      if (
        (saved.estimatedArrivalDate?.getTime() ?? null) !==
        (date?.getTime() ?? null)
      )
        return invalidStage();
      return ok({
        productionStartedAt: saved.productionStartedAt,
        estimatedArrivalDate: date,
      });
    }
    if (!allSent(await getVendorOrders(tx, poId))) return invalidStage();
    const now = new Date();
    await tx.preOrder.update({
      where: { id: poId },
      data: { productionStartedAt: now, estimatedArrivalDate: date },
    });
    await moveOrders(
      tx,
      poId,
      ["PAID", "SENT_TO_VENDOR"],
      "IN_PRODUCTION",
      now,
    );
    return ok({ productionStartedAt: now, estimatedArrivalDate: date });
  });
}

const qty = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 2147483647;

export async function recordArrivals(poId: string, body: unknown) {
  if (!isRecord(body) || !Array.isArray(body.items) || body.items.length === 0)
    return fail("Isi barang yang sudah dihitung.");
  const items: unknown[] = body.items;
  // Tanggal datang dari pop-up; tanpa tanggal = sekarang.
  const { arrivedOn } = body;
  if (
    arrivedOn !== undefined &&
    (!validDate(arrivedOn) || arrivedOn > jakartaDay())
  )
    return fail("Tanggal datang tidak valid.");
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId, true);
    if (!po || po.status !== "CLOSED")
      return po?.status === "COMPLETED" ? poCompleted() : invalidStage();
    const state = await tx.preOrder.findUniqueOrThrow({ where: { id: poId } });
    // Begitu barang datang, pesanan bisa siap diambil dan email ke pembeli memuat
    // lokasinya, jadi lokasi pembagian wajib ada lebih dulu.
    if (!state.distributionLocation?.trim())
      return fail(
        "Isi lokasi pembagian dulu di Atur PO.",
        409,
        "DISTRIBUTION_LOCATION_REQUIRED",
      );
    if (!state.productionStartedAt && !(await beginProduction(tx, poId)))
      return invalidStage();
    const current = await arrivalChecklist(tx, poId);
    const byKey = new Map(
      current.map((row) => [
        JSON.stringify([row.productId, row.variantKey]),
        row,
      ]),
    );
    const next = new Map<
      string,
      {
        productId: string;
        variantKey: string;
        promisedQty: number;
        receivedQty: number;
        shortages: Allocation[];
      }
    >();
    for (const item of items) {
      if (!isRecord(item) || !qty(item.receivedQty))
        return fail("Jumlah barang datang tidak valid.");
      const key = JSON.stringify([item.productId, item.variantKey]);
      const row = byKey.get(key);
      if (!row || next.has(key)) return fail("Barang atau varian tidak valid.");
      // Barang datang tidak boleh lebih dari pesanan (sama dengan jendela Catat).
      if (item.receivedQty > row.promisedQty)
        return fail("Ada jumlah yang melebihi pesanan.");
      const shortages: Allocation[] = [];
      const seen = new Set<string>();
      if (item.shortages !== undefined && !Array.isArray(item.shortages))
        return fail("Alokasi kekurangan tidak valid.");
      for (const allocation of item.shortages ?? []) {
        if (
          !isRecord(allocation) ||
          typeof allocation.subsectionId !== "string" ||
          !qty(allocation.missingQty) ||
          allocation.missingQty === 0 ||
          (allocation.note !== undefined && typeof allocation.note !== "string")
        )
          return fail("Alokasi kekurangan tidak valid.");
        const { subsectionId, missingQty } = allocation;
        const demand = row.subsections.find((s) => s.id === subsectionId);
        if (!demand || missingQty > demand.orderedQty || seen.has(subsectionId))
          return fail("Alokasi kekurangan tidak sesuai pesanan bidang.");
        seen.add(subsectionId);
        shortages.push({
          subsectionId,
          missingQty,
          ...(typeof allocation.note === "string" && allocation.note.trim()
            ? { note: allocation.note.trim() }
            : {}),
        });
      }
      const shortage = Math.max(0, row.promisedQty - item.receivedQty);
      const allocated = shortages.reduce((sum, s) => sum + s.missingQty, 0);
      const unassignedDemand =
        row.promisedQty -
        row.subsections.reduce((sum, s) => sum + s.orderedQty, 0);
      if (allocated > shortage || shortage - allocated > unassignedDemand)
        return fail("Alokasikan kekurangan ke bidang yang terdampak.");
      next.set(key, {
        productId: row.productId,
        variantKey: row.variantKey,
        promisedQty: row.promisedQty,
        receivedQty: item.receivedQty,
        shortages,
      });
    }
    const now = new Date();
    const recordedAt = arrivedOn
      ? new Date(`${arrivedOn}T12:00:00+07:00`)
      : now;
    for (const data of next.values()) {
      const { count } = await tx.arrivalRecord.updateMany({
        where: { poId, productId: data.productId, variantKey: data.variantKey },
        data: { ...data, recordedAt },
      });
      if (!count)
        await tx.arrivalRecord.create({
          data: { poId, ...data, recordedAt },
        });
    }
    await syncShortages(
      tx,
      poId,
      current.map((row) => ({
        ...row,
        receivedQty:
          next.get(JSON.stringify([row.productId, row.variantKey]))
            ?.receivedQty ?? row.receivedQty,
      })),
    );
    const allArrived =
      current.length > 0 &&
      [...byKey].every(
        ([key, row]) => row.receivedQty !== null || next.has(key),
      );
    if (allArrived && state.currentStep < 5) {
      await tx.preOrder.update({
        where: { id: poId },
        data: { currentStep: 5 },
      });
      const ready = await moveOrders(
        tx,
        poId,
        ["PAID", "SENT_TO_VENDOR", "IN_PRODUCTION"],
        "READY_FOR_PICKUP",
        now,
      );
      await queueBuyerStatus(tx, ready, ["PICKUP"]);
    }
    return ok({ allArrived, recordedItems: [...next.values()] });
  });
}
