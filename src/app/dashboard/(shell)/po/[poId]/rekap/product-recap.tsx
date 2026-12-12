"use client";

import { ProductThumb } from "@/components/product-thumb";
import type { RecapProduct } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { variantTable } from "@/lib/variant-table";

import type { ProductSources } from "./package-recap";

type Breakdown = RecapProduct["breakdown"];

const sum = (rows: Breakdown) => rows.reduce((total, b) => total + b.qty, 0);

/**
 * Rekap barang (hi-fi 30). Barang dengan ≥2 jenis varian tampil sebagai kartu tabel;
 * sisanya sebagai kartu kecil (desktop) atau baris (HP).
 */
export function ProductRecapList({
  products,
  sources,
}: {
  products: RecapProduct[];
  /** Kalau diisi, tiap barang menampilkan "dari paket … · satuan …". */
  sources?: ProductSources;
}) {
  if (!products.length)
    return (
      <p className="text-body-sm text-foreground-secondary bg-card rounded-xl border py-10 text-center">
        Belum ada barang yang dipesan.
      </p>
    );

  const matrix = products.filter((p) => p.variants.length >= 2);
  const simple = products.filter((p) => p.variants.length < 2);
  return (
    <div className="max-md:bg-card max-md:shadow-card flex flex-col gap-3.5 max-md:gap-0 max-md:rounded-xl max-md:border max-md:p-3.5">
      {matrix.map((p) => (
        <MatrixCard
          key={p.productId}
          product={p}
          source={sources?.get(p.productId)}
        />
      ))}
      {simple.length > 0 && (
        <ul className="grid gap-3.5 max-md:gap-0 max-md:divide-y md:grid-cols-2">
          {simple.map((p) => (
            <SimpleItem
              key={p.productId}
              product={p}
              source={sources?.get(p.productId)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

type Source = ReturnType<ProductSources["get"]>;

/** "Dari paket 100 · satuan 20"; kosong kalau barang ini tidak ada di paket. */
function sourceText(source: Source) {
  if (!source?.pkg) return null;
  return `Dari paket ${source.pkg}${source.single ? ` · satuan ${source.single}` : ""}`;
}

function Heading({
  product,
  source,
}: {
  product: RecapProduct;
  source?: Source;
}) {
  const origin = sourceText(source);
  return (
    <div className="flex items-center gap-3">
      <ProductThumb src={product.imageUrl} className="md:hidden" />
      <div className="min-w-0 flex-1">
        <p className="text-body-lg md:text-h5 font-extrabold">{product.name}</p>
        <p className="text-label text-foreground-secondary">
          {product.vendorName ?? "Vendor belum diisi"}
          {origin && ` · ${origin}`}
        </p>
      </div>
      <p className="shrink-0 font-extrabold">
        <span className="md:text-primary text-[20px] tracking-[-0.02em] md:text-[44px] md:leading-none">
          {product.totalQty}
        </span>{" "}
        <span className="text-label md:text-body-sm">pcs</span>
      </p>
    </div>
  );
}

/** "S 2 · M 8 · L 9" untuk barang dengan satu jenis varian. */
function variantLine(product: RecapProduct) {
  const [type] = product.variants;
  if (!type) return null;
  return type.options
    .map((option) => {
      const qty = sum(
        product.breakdown.filter((b) => b.options[type.typeName] === option),
      );
      return qty ? `${option} ${qty}` : null;
    })
    .filter(Boolean)
    .join(" · ");
}

function SimpleItem({
  product,
  source,
}: {
  product: RecapProduct;
  source?: Source;
}) {
  const line = variantLine(product);
  const origin = sourceText(source);
  return (
    <li className="md:bg-card md:shadow-card flex items-center gap-3 py-3 md:rounded-xl md:border md:p-5">
      <ProductThumb src={product.imageUrl} className="md:hidden" />
      <div className="min-w-0 flex-1">
        <p className="text-body-lg md:text-h6 font-extrabold">{product.name}</p>
        <p className="text-label text-foreground-secondary">
          {product.vendorName ?? "Vendor belum diisi"}
          {origin && ` · ${origin}`}
          {line && <span className="md:hidden"> · {line}</span>}
        </p>
        {line && (
          <p className="text-body-sm mt-2 hidden font-semibold md:block">
            {line}
          </p>
        )}
      </div>
      <span className="text-h6 md:text-h2 shrink-0">{product.totalQty}</span>
    </li>
  );
}

/** Kolom nama tetap di kiri saat tabel digeser (HP); latarnya ikut baris. */
const labelCell =
  "sticky left-0 z-10 bg-inherit pr-2 pl-3 text-left whitespace-nowrap md:pl-2.5";

/** Tabel varian (aturan di `variantTable`): kolom ukuran, baris kombinasi jenis lain. */
function MatrixCard({
  product,
  source,
}: {
  product: RecapProduct;
  source?: Source;
}) {
  const table = variantTable(product);
  if (!table) return null;

  return (
    <section className="md:bg-card md:shadow-card flex flex-col gap-3 pb-3 max-md:border-b md:gap-4 md:rounded-2xl md:border md:p-6">
      <Heading product={product} source={source} />

      <div className="overflow-x-auto max-md:rounded-lg max-md:border">
        <table className="w-full text-center tabular-nums">
          <thead className="text-caption text-foreground-secondary font-bold tracking-[0.06em] uppercase">
            <tr className="bg-muted md:bg-card md:border-b">
              <th scope="col" className={cn(labelCell, "py-2.5 font-bold")}>
                {table.rowHeader}
              </th>
              {table.columns.map((col) => (
                <th key={col} scope="col" className="px-1.5 py-2.5 md:px-2">
                  <span className="md:bg-accent md:text-accent-foreground md:text-body-sm inline-flex justify-center rounded-full font-bold md:min-w-9 md:px-2.5 md:py-1 md:font-extrabold md:tracking-normal">
                    {col}
                  </span>
                </th>
              ))}
              <th scope="col" className="px-2 py-2.5 font-bold">
                Total
              </th>
            </tr>
          </thead>
          <tbody className="text-body md:text-h6 divide-y">
            {table.rows.map((row) => {
              const child = row.kind === "child";
              const weight = child
                ? "text-foreground-secondary font-semibold md:font-bold"
                : "font-extrabold";
              return (
                <tr
                  key={row.key}
                  className={row.kind === "group" ? "bg-muted" : "bg-card"}
                >
                  <th
                    scope="row"
                    className={cn(
                      labelCell,
                      "text-body-sm md:text-body py-2 md:py-2.5",
                      weight,
                      child && "pl-6 md:pl-7",
                    )}
                  >
                    {row.label}
                  </th>
                  {row.qty.map((qty, i) => (
                    <td key={table.columns[i]} className={cn("px-1.5", weight)}>
                      {qty}
                    </td>
                  ))}
                  <td className={cn("px-2", weight)}>{row.total}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="text-body md:text-h6 border-foreground border-t-2 font-extrabold max-md:border-t">
            <tr className="bg-muted md:bg-card">
              <th
                scope="row"
                className={cn(labelCell, "text-body-sm py-2.5 font-bold")}
              >
                Total
              </th>
              {table.totals.map((qty, i) => (
                <td key={table.columns[i]} className="px-1.5">
                  {qty}
                </td>
              ))}
              <td className="px-2">{table.total}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
