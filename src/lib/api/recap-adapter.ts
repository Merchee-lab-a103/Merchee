// Adapt the product recap response to the shared recap view.
import type { Product, RecapProduct, RecapVariant } from "./types";

type Loose = Record<string, unknown>;

/**
 * Belum ada foto dan urutan varian, jadi keduanya diambil dari data barang (`GET /products`).
 */
export function toRecapProduct(raw: Loose, product?: Product): RecapProduct {
  if (Array.isArray(raw.breakdown)) return raw as RecapProduct;
  const rows = (raw.variantBreakdown ?? []) as Loose[];
  const breakdown = rows.map(({ qty, selectedOptions, ...rest }) => ({
    options: Object.fromEntries(
      Object.entries((selectedOptions as Loose | undefined) ?? rest).map(
        ([typeName, option]) => [typeName, String(option)],
      ),
    ),
    qty: Number(qty),
  }));
  return {
    productId: String(raw.productId),
    vendorId: product?.vendorId ?? null,
    name: String(raw.name),
    imageUrl: (raw.imageUrl as string) ?? product?.imageUrl ?? null,
    vendorName: (raw.vendorName as string) ?? null,
    vendorSource: (raw.vendorSource as string) ?? product?.vendorSource ?? null,
    totalQty: Number(raw.totalQty),
    variants: mergeVariants(product?.variants ?? [], breakdown),
    breakdown: breakdown.length
      ? breakdown
      : [{ options: {}, qty: Number(raw.totalQty) }],
  };
}

/**
 * Urutan jenis & opsi mengikuti isian PIC. Opsi yang sudah dipesan tapi tidak ada lagi
 * di data barang (mis. dihapus setelah ada pesanan) tetap ditambahkan di belakang.
 */
function mergeVariants(
  base: RecapVariant[],
  breakdown: RecapProduct["breakdown"],
): RecapVariant[] {
  const variants = base.map(({ typeName, options }) => ({
    typeName,
    options: [...options],
  }));
  for (const { options } of breakdown)
    for (const [typeName, option] of Object.entries(options)) {
      let variant = variants.find((v) => v.typeName === typeName);
      if (!variant) variants.push((variant = { typeName, options: [] }));
      if (!variant.options.includes(option)) variant.options.push(option);
    }
  return variants;
}
