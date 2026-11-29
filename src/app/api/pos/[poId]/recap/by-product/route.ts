import { NextRequest } from "next/server";
import { fail, ok } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { isRecord } from "@/lib/buyer-variants";
import { prisma } from "@/lib/prisma";

type VariantTotal = {
  selectedOptions: Record<string, string>;
  qty: number;
};

type ProductTotal = {
  productId: string;
  name: string;
  vendorName: string | null;
  totalQty: number;
  variants: Map<string, VariantTotal>;
};

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (po.status !== "CLOSED" && po.status !== "COMPLETED") {
    return fail("Rekap tersedia setelah PO ditutup.", 409, "INVALID_STATUS");
  }

  const vendorId = req.nextUrl.searchParams.get("vendorId") || null;
  const lines = await prisma.orderItem.findMany({
    where: {
      order: { poId },
      product: { poId, ...(vendorId ? { vendorId } : {}) },
    },
    select: {
      quantity: true,
      selectedOptions: true,
      product: {
        select: {
          id: true,
          name: true,
          vendorName: true,
          vendor: { select: { name: true } },
        },
      },
    },
  });

  const totals = new Map<string, ProductTotal>();
  for (const line of lines) {
    const { id, name, vendorName, vendor } = line.product;
    let product = totals.get(id);
    if (!product) {
      product = {
        productId: id,
        name,
        vendorName: vendor?.name ?? vendorName,
        totalQty: 0,
        variants: new Map(),
      };
      totals.set(id, product);
    }

    const options = isRecord(line.selectedOptions) ? line.selectedOptions : {};
    const entries = Object.keys(options)
      .sort()
      .flatMap((name) => {
        const value = options[name];
        return typeof value === "string" ? [[name, value] as const] : [];
      });
    const key = JSON.stringify(entries);
    const variant = product.variants.get(key) ?? {
      selectedOptions: Object.fromEntries(entries),
      qty: 0,
    };
    variant.qty += line.quantity;
    product.variants.set(key, variant);
    product.totalQty += line.quantity;
  }

  const products = Array.from(totals.values(), ({ variants, ...product }) => ({
    ...product,
    variantBreakdown: [...variants]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, variant]) => variant),
  })).sort(
    (a, b) =>
      a.name.localeCompare(b.name, "id") ||
      a.productId.localeCompare(b.productId),
  );

  return ok({ poId, vendorFilter: vendorId, products });
}
