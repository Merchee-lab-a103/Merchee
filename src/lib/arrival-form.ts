import type { ArrivalRow } from "@/lib/api/types";

/** Logika pop-up "Catat barang datang" dan tabel Barang datang di Produksi. */

export const rowKey = (row: Pick<ArrivalRow, "productId" | "variantKey">) =>
  JSON.stringify([row.productId, row.variantKey]);

export type ArrivalProduct = {
  productId: string;
  name: string;
  variants: ArrivalRow["variants"];
  rows: ArrivalRow[];
};

/** Baris per varian dikelompokkan per barang, urut nama. */
export function groupProducts(rows: ArrivalRow[]): ArrivalProduct[] {
  const products = new Map<string, ArrivalProduct>();
  for (const row of rows) {
    const product = products.get(row.productId) ?? {
      productId: row.productId,
      name: row.name,
      variants: row.variants,
      rows: [],
    };
    product.rows.push(row);
    products.set(row.productId, product);
  }
  return [...products.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "id"),
  );
}

export const hasVariants = (product: ArrivalProduct) =>
  product.rows.some((row) => Object.keys(row.options).length > 0);

/**
 * Tata letak tabel varian: baris = jenis dengan pilihan terbanyak (mis. Ukuran),
 * kolom = jenis kedua (mis. Lengan). Tiga jenis atau lebih jadi daftar biasa.
 */
export function variantGrid(product: ArrivalProduct) {
  const types = product.variants.filter((v) => v.options.length > 0);
  if (types.length === 0 || types.length > 2) return null;
  const [rows, cols] =
    types.length === 2 && types[1].options.length > types[0].options.length
      ? [types[1], types[0]]
      : [types[0], types[1]];
  const cell = (row: string, col?: string) =>
    product.rows.find(
      (r) =>
        r.options[rows.typeName] === row &&
        (!cols || r.options[cols.typeName] === col),
    );
  return {
    rowType: rows,
    colType: cols ?? null,
    rows: rows.options.filter((value) =>
      cols ? cols.options.some((col) => cell(value, col)) : cell(value),
    ),
    cell,
  };
}

/** "Kurang 1 Kaos L Panjang". */
export function shortageText(row: ArrivalRow, missing: number) {
  return [`Kurang ${missing}`, row.name, ...Object.values(row.options)].join(
    " ",
  );
}

export type Allocation = Record<string, number>;

/**
 * Pembagian kekurangan ke bidang, aturannya sama dengan BE: tiap bidang paling
 * banyak sejumlah pesanannya, dan sisa yang tidak dibagi harus tertampung
 * pesanan tanpa bidang. Bawaan: pakai pembagian tersimpan kalau masih cocok,
 * kalau tidak isi bidang dengan pesanan terbanyak lebih dulu.
 */
export function defaultAllocation(row: ArrivalRow, missing: number) {
  if (missing <= 0) return {};
  const saved = Object.fromEntries(
    row.shortages.map((s) => [s.subsectionId, s.missingQty]),
  );
  if (row.shortages.length && !allocationProblem(row, missing, saved))
    return saved;
  const result: Allocation = {};
  let left = missing;
  for (const section of [...row.subsections].sort(
    (a, b) => b.orderedQty - a.orderedQty,
  )) {
    if (left <= 0) break;
    const take = Math.min(left, section.orderedQty);
    result[section.id] = take;
    left -= take;
  }
  return result;
}

export function allocationProblem(
  row: ArrivalRow,
  missing: number,
  allocation: Allocation,
) {
  const allocated = Object.values(allocation).reduce((a, b) => a + b, 0);
  const unassigned =
    row.promisedQty - row.subsections.reduce((a, s) => a + s.orderedQty, 0);
  if (
    row.subsections.some((s) => (allocation[s.id] ?? 0) > s.orderedQty) ||
    allocated > missing
  )
    return "Jumlah per bidang melebihi kekurangan atau pesanannya.";
  if (missing - allocated > unassigned)
    return `Bagikan ${missing - allocated - unassigned} lagi ke bidang.`;
  return null;
}

export type ArrivalStatus =
  | { kind: "PENDING" }
  | { kind: "PARTIAL" }
  | { kind: "SHORT"; missing: number }
  | { kind: "COMPLETE"; at: string | null };

/** Status satu barang di tabel Barang datang. */
export function productStatus(rows: ArrivalRow[]): ArrivalStatus {
  const recorded = rows.filter((r) => r.receivedQty !== null);
  const missing = recorded.reduce(
    (sum, r) => sum + Math.max(0, r.promisedQty - r.receivedQty!),
    0,
  );
  if (missing) return { kind: "SHORT", missing };
  if (!recorded.length) return { kind: "PENDING" };
  if (recorded.length < rows.length) return { kind: "PARTIAL" };
  const dates = recorded.flatMap((r) => r.recordedAt ?? []).sort();
  return { kind: "COMPLETE", at: dates.at(-1) ?? null };
}

export type ArrivalTab = { id: string; label: string; productIds: string[] };

/**
 * Tab pop-up: satu per vendor, semua toko online jadi satu tab "Toko online".
 * Barang tanpa vendor (data lama) masuk tab "Lainnya".
 */
export function arrivalTabs(
  vendors: {
    id: string;
    vendorName: string;
    paymentScheme: string;
    items: { productId: string | null }[];
  }[],
  rows: ArrivalRow[],
): ArrivalTab[] {
  const tabs: ArrivalTab[] = [];
  const online: ArrivalTab = {
    id: "online",
    label: "Toko online",
    productIds: [],
  };
  const owned = new Set<string>();
  for (const vendor of vendors) {
    const ids = vendor.items.flatMap((item) =>
      item.productId && !owned.has(item.productId) ? [item.productId] : [],
    );
    ids.forEach((id) => owned.add(id));
    if (vendor.paymentScheme === "ONLINE_STORE") online.productIds.push(...ids);
    else if (ids.length)
      tabs.push({ id: vendor.id, label: vendor.vendorName, productIds: ids });
  }
  const rest = [
    ...new Set(rows.map((r) => r.productId).filter((id) => !owned.has(id))),
  ];
  return [
    ...tabs,
    ...(online.productIds.length ? [online] : []),
    ...(rest.length
      ? [{ id: "other", label: "Lainnya", productIds: rest }]
      : []),
  ].filter((tab) => rows.some((r) => tab.productIds.includes(r.productId)));
}
