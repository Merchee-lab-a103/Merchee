import type { OrderStatus, PoStatus } from "@prisma/client";

export type VariantGroup = { typeName: string; options: string[] };

export function variantSelectionKey(
  productId: string,
  options: Record<string, string>,
) {
  return JSON.stringify([
    productId,
    Object.keys(options)
      .sort()
      .map((name) => [name, options[name]]),
  ]);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isSizeVariant(typeName: string) {
  return typeName.trim().toLowerCase() === "ukuran";
}

export function hasEditableSize(variants: VariantGroup[]) {
  return (
    variants.some(({ typeName }) => isSizeVariant(typeName)) &&
    variants.every(({ options }) => options.length > 0)
  );
}

export function canChangeOrderOptions(
  orderStatus: OrderStatus,
  po: { status: PoStatus; sizeChangeDeadline: Date | null },
  now = Date.now(),
) {
  return (
    orderStatus === "PAID" &&
    po.status === "OPEN" &&
    po.sizeChangeDeadline !== null &&
    now < po.sizeChangeDeadline.getTime()
  );
}

export function validateVariantOptions(
  variants: VariantGroup[],
  value: unknown,
) {
  if (!isRecord(value) || Object.keys(value).length !== variants.length)
    return null;

  const entries: [string, string][] = [];
  for (const { typeName, options } of variants) {
    const selected = value[typeName];
    if (
      !Object.hasOwn(value, typeName) ||
      typeof selected !== "string" ||
      !options.includes(selected)
    )
      return null;
    entries.push([typeName, selected]);
  }
  return Object.fromEntries(entries);
}
