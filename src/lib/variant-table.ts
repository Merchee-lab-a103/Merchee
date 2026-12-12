import type { RecapProduct } from "@/lib/api/types";

type Breakdown = RecapProduct["breakdown"];

export type VariantRow = {
  key: string;
  label: string;
  /** group: baris kelompok (3+ jenis) yang membawa subtotal; child: isi kelompok. */
  kind: "plain" | "group" | "child";
  /** Jumlah per kolom, urut sesuai `columns`. */
  qty: number[];
  total: number;
};

export type VariantTable = {
  /** Jenis varian yang jadi kolom. */
  columnType: string;
  columns: string[];
  /** Judul kolom pertama, mis. "Warna / Lengan". */
  rowHeader: string;
  rows: VariantRow[];
  totals: number[];
  total: number;
};

const SIZE_TYPE = /ukuran|size/i;

/** Semua kombinasi opsi dari beberapa jenis varian, urut sesuai isian PIC. */
function combinations(types: RecapProduct["variants"]) {
  return types.reduce<Record<string, string>[]>(
    (combos, type) =>
      combos.flatMap((combo) =>
        type.options.map((option) => ({ ...combo, [type.typeName]: option })),
      ),
    [{}],
  );
}

const matches = (b: Breakdown[number], picked: Record<string, string>) =>
  Object.entries(picked).every(([type, option]) => b.options[type] === option);

/**
 * Tabel rekap untuk barang dengan ≥2 jenis varian. Kolom selalu ukuran (kalau tidak ada,
 * jenis varian pertama); baris = kombinasi jenis lain. Dengan 3+ jenis, baris dikelompokkan
 * per jenis berikutnya dan baris kelompok membawa subtotal. Baris berjumlah 0 disembunyikan.
 */
export function variantTable(product: RecapProduct): VariantTable | null {
  const { variants, breakdown } = product;
  if (variants.length < 2) return null;

  const columnIndex = Math.max(
    0,
    variants.findIndex((v) => SIZE_TYPE.test(v.typeName)),
  );
  const column = variants[columnIndex];
  const [group, ...rest] = variants.filter((_, i) => i !== columnIndex);

  const row = (
    key: string,
    label: string,
    kind: VariantRow["kind"],
    picked: Record<string, string>,
  ): VariantRow => {
    const qty = column.options.map((option) =>
      breakdown
        .filter((b) => matches(b, { ...picked, [column.typeName]: option }))
        .reduce((total, b) => total + b.qty, 0),
    );
    return { key, label, kind, qty, total: qty.reduce((a, b) => a + b, 0) };
  };

  const rows = group.options.flatMap((option) => {
    const picked = { [group.typeName]: option };
    if (!rest.length) return [row(option, option, "plain", picked)];
    const children = combinations(rest).map((combo) =>
      row(
        JSON.stringify([option, ...Object.values(combo)]),
        Object.values(combo).join(" · "),
        "child",
        { ...picked, ...combo },
      ),
    );
    return [row(option, option, "group", picked), ...children];
  });

  const all = row("", "Total", "plain", {});
  return {
    columnType: column.typeName,
    columns: column.options,
    rowHeader: [group, ...rest].map((v) => v.typeName).join(" / "),
    rows: rows.filter((r) => r.total > 0),
    totals: all.qty,
    total: all.total,
  };
}
