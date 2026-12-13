/* eslint-disable @typescript-eslint/no-explicit-any */
import { fail } from "@/lib/api-stub";

export const paymentProviderCodes = [
  "BCA",
  "MANDIRI",
  "BNI",
  "BRI",
  "GOPAY",
  "OVO",
  "DANA",
  "QRIS",
] as const;

export function isDraft(po: { status: string }) {
  return po.status === "DRAFT";
}

export function poNotEditable() {
  return fail(
    "PO yang sudah dipublikasikan tidak dapat diubah.",
    409,
    "PO_NOT_EDITABLE",
  );
}

export function validNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function validPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

export function serializeProduct(product: any) {
  return {
    id: product.id,
    poId: product.poId,
    name: product.name,
    price: product.price,
    imageUrl: product.imageUrl,
    designFileUrl: product.designFileUrl,
    designFileName: product.designFileName,
    designFileSize: product.designFileSize,
    vendorId: product.vendorId,
    vendorName: product.vendorName,
    vendorSource: product.vendorSource,
    costPerPiece: product.costPerPiece,
    sampleStatus: product.sampleStatus,
    variants: product.variants ?? [],
  };
}

export function serializePackage(pkg: any) {
  const items = (pkg.items ?? []).map((item: any) => ({
    id: item.id,
    productId: item.productId,
    quantity: item.quantity,
    product: item.product ? serializeProduct(item.product) : undefined,
  }));
  const originalPrice = items.reduce(
    (total: number, item: any) =>
      total + (item.product?.price ?? 0) * item.quantity,
    0,
  );
  return {
    id: pkg.id,
    poId: pkg.poId,
    name: pkg.name,
    packagePrice: pkg.packagePrice,
    imageUrl: pkg.imageUrl,
    items,
    originalPrice,
    savings: originalPrice - pkg.packagePrice,
  };
}

export function publishReadiness(po: any) {
  const missingItems: string[] = [];
  if ((po._count?.products ?? 0) + (po._count?.packages ?? 0) === 0)
    missingItems.push("productsOrPackages");
  if (!po.orderDeadline) missingItems.push("orderDeadline");
  if (!po.sizeChangeDeadline) missingItems.push("sizeChangeDeadline");
  // Dipakai tenggat vendor, filter Cari vendor, dan info pengambilan pembeli.
  if (!po.distributionDate) missingItems.push("distributionDate");
  if ((po._count?.paymentMethods ?? 0) === 0)
    missingItems.push("paymentMethods");
  if (po.targetType === "STAFF" && (po._count?.subsections ?? 0) === 0)
    missingItems.push("subsections");
  return {
    hasProductsOrPackages: !missingItems.includes("productsOrPackages"),
    hasSchedule:
      !missingItems.includes("orderDeadline") &&
      !missingItems.includes("sizeChangeDeadline") &&
      !missingItems.includes("distributionDate"),
    hasPaymentMethods: !missingItems.includes("paymentMethods"),
    missingItems,
  };
}
