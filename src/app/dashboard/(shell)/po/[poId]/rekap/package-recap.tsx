"use client";

import type { RecapBuyer, RecapProduct } from "@/lib/api/types";

type Line = RecapBuyer["items"][number];

export type PackageRecap = {
  name: string;
  /** Jumlah bungkus = pesanan yang memilih paket ini (satu pesanan maks. satu paket). */
  count: number;
  /** Isi tiap bungkus menurut varian (satu baris per barang), dari yang paling banyak. */
  combos: { items: string[]; count: number }[];
};

/** Barang yang dihitung dari paket vs dibeli satuan, per `productId`. */
export type ProductSources = Map<string, { pkg: number; single: number }>;

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "id");

/** Isi satu bungkus: ["1 Celana (Mihu, hitam, L)", "1 Jaket"], ditampilkan dengan " + ". */
function comboItems(items: Line[]) {
  return [...items]
    .sort((a, b) => a.productName.localeCompare(b.productName, "id"))
    .map((i) => {
      const options = Object.values(i.options).join(", ");
      return `${i.quantity} ${i.productName}${options ? ` (${options})` : ""}`;
    });
}

/** Rekap paket dari data per orang. */
export function summarizePackages(buyers: RecapBuyer[]): PackageRecap[] {
  const packages = new Map<
    string,
    { count: number; combos: Map<string, { items: string[]; count: number }> }
  >();
  for (const buyer of buyers) {
    const items = buyer.items.filter((i) => i.packageName);
    const name = items[0]?.packageName;
    if (!name) continue;
    const pkg = packages.get(name) ?? { count: 0, combos: new Map() };
    pkg.count++;
    const lines = comboItems(items);
    const key = lines.join("\n");
    const combo = pkg.combos.get(key) ?? { items: lines, count: 0 };
    combo.count++;
    pkg.combos.set(key, combo);
    packages.set(name, pkg);
  }
  return [...packages]
    .map(([name, pkg]) => ({
      name,
      count: pkg.count,
      combos: [...pkg.combos.values()].sort((a, b) => b.count - a.count),
    }))
    .sort(byName);
}

export function productSources(buyers: RecapBuyer[]): ProductSources {
  const sources: ProductSources = new Map();
  for (const item of buyers.flatMap((b) => b.items)) {
    const row = sources.get(item.productId) ?? { pkg: 0, single: 0 };
    if (item.packageName) row.pkg += item.quantity;
    else row.single += item.quantity;
    sources.set(item.productId, row);
  }
  return sources;
}

/**
 * Rekap barang dari sebagian baris pesanan (mis. satu bidang, hanya beli satuan).
 * Foto, vendor, dan urutan varian diambil dari rekap per barang.
 */
export function recapFromLines(
  lines: Line[],
  catalog: RecapProduct[],
): RecapProduct[] {
  const totals = new Map<
    string,
    Map<string, { options: Record<string, string>; qty: number }>
  >();
  for (const line of lines) {
    const rows = totals.get(line.productId) ?? new Map();
    const key = JSON.stringify(Object.entries(line.options).sort());
    const row = rows.get(key) ?? { options: line.options, qty: 0 };
    row.qty += line.quantity;
    rows.set(key, row);
    totals.set(line.productId, rows);
  }
  return catalog.flatMap((product) => {
    const rows = totals.get(product.productId);
    if (!rows) return [];
    const breakdown = [...rows.values()];
    return [
      {
        ...product,
        totalQty: breakdown.reduce((sum, b) => sum + b.qty, 0),
        breakdown,
      },
    ];
  });
}

/** Kartu tiap paket: jumlah bungkus dan isi per bungkus. */
export function PackageRecapList({ packages }: { packages: PackageRecap[] }) {
  if (!packages.length) return null;
  return (
    <div className="grid gap-3.5 md:grid-cols-2">
      {packages.map((pkg) => (
        <section
          key={pkg.name}
          className="bg-card flex flex-col gap-2.5 rounded-xl border p-4"
        >
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-body-lg md:text-h6 min-w-0 font-extrabold">
              {pkg.name}
            </p>
            <p className="text-body-sm shrink-0">
              <span className="text-body-lg md:text-h6 font-extrabold">
                {pkg.count}
              </span>{" "}
              bungkus
            </p>
          </div>

          <table className="text-body-sm w-full">
            <thead className="text-label text-foreground-secondary text-left">
              <tr className="border-b">
                <th className="py-1.5 font-semibold">Isi per bungkus</th>
                <th className="py-1.5 text-right font-semibold">Bungkus</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {pkg.combos.map((combo) => (
                <tr key={combo.items.join("\n")} className="align-top">
                  {/* "1 Celana (Mihu, hitam, L) + 1 Jaket" */}
                  <td className="py-2 pr-3">{combo.items.join(" + ")}</td>
                  <td className="py-2 text-right font-bold tabular-nums">
                    {combo.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
