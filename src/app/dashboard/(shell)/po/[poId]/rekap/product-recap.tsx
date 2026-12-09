"use client";

import { useState, type ReactNode } from "react";

import { ProductThumb } from "@/components/product-thumb";
import type { RecapProduct } from "@/lib/api/types";
import { cn } from "@/lib/utils";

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

/**
 * Tabel jenis varian pertama × kedua. Jenis ketiga dst. jadi chip di atas tabel:
 * "Semua" menjumlahkan semuanya, jadi total kartu tidak berubah; chip lain menyaring isi tabel.
 */
function MatrixCard({
  product,
  source,
}: {
  product: RecapProduct;
  source?: Source;
}) {
  const [rowType, colType, ...extra] = product.variants;
  const [picked, setPicked] = useState<Record<string, string>>({});

  const rows = product.breakdown.filter((b) =>
    extra.every(
      (t) =>
        !picked[t.typeName] || b.options[t.typeName] === picked[t.typeName],
    ),
  );
  const qty = (row?: string, col?: string) =>
    sum(
      rows.filter(
        (b) =>
          (row === undefined || b.options[rowType.typeName] === row) &&
          (col === undefined || b.options[colType.typeName] === col),
      ),
    );

  return (
    <section className="md:bg-card md:shadow-card flex flex-col gap-3 pb-3 max-md:border-b md:gap-4 md:rounded-2xl md:border md:p-6">
      <Heading product={product} source={source} />

      {extra.map((type) => (
        <div key={type.typeName} className="flex flex-wrap gap-1.5">
          <Chip
            active={!picked[type.typeName]}
            onClick={() =>
              setPicked((all) => {
                const next = { ...all };
                delete next[type.typeName];
                return next;
              })
            }
          >
            Semua {type.typeName.toLowerCase()}
          </Chip>
          {type.options.map((option) => (
            <Chip
              key={option}
              active={picked[type.typeName] === option}
              onClick={() =>
                setPicked((all) => ({ ...all, [type.typeName]: option }))
              }
            >
              {option}{" "}
              <span className="font-semibold opacity-70">
                {sum(
                  product.breakdown.filter(
                    (b) => b.options[type.typeName] === option,
                  ),
                )}
              </span>
            </Chip>
          ))}
        </div>
      ))}

      <div className="overflow-x-auto max-md:rounded-lg max-md:border">
        <table className="w-full text-center tabular-nums">
          <thead className="text-caption text-foreground-secondary max-md:bg-muted font-bold tracking-[0.06em] uppercase">
            <tr className="md:border-b">
              <th className="py-2.5 font-bold">{rowType.typeName}</th>
              {colType.options.map((col) => (
                <th key={col} className="px-2 py-2.5 font-bold">
                  {col}
                </th>
              ))}
              <th className="px-2 py-2.5 font-bold">Total</th>
            </tr>
          </thead>
          <tbody className="text-body md:text-h6 divide-y">
            {rowType.options.map((row) => (
              <tr key={row}>
                <th className="py-2 md:py-2.5">
                  <span className="md:bg-accent md:text-accent-foreground text-body-sm inline-flex min-w-9 justify-center rounded-full px-2 py-1 font-extrabold">
                    {row}
                  </span>
                </th>
                {colType.options.map((col) => (
                  <td key={col} className="font-semibold md:font-extrabold">
                    {qty(row, col)}
                  </td>
                ))}
                <td className="font-extrabold">{qty(row)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="text-body md:text-h6 max-md:bg-muted border-foreground border-t-2 font-extrabold max-md:border-t">
            <tr>
              <th className="text-body-sm py-2.5 font-bold">Total</th>
              {colType.options.map((col) => (
                <td key={col}>{qty(undefined, col)}</td>
              ))}
              <td>{qty()}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "text-label focus-visible:ring-ring h-8 rounded-full border px-3 font-bold outline-none focus-visible:ring-4",
        active
          ? "bg-foreground text-primary-foreground border-foreground"
          : "bg-card",
      )}
    >
      {children}
    </button>
  );
}
