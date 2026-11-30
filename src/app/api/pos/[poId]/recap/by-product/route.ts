import type { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { invalidStage, readRecap, summarizeProducts } from "@/lib/po-workflow";

export async function GET(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/recap/by-product">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (!po) return errorResponse;
  if (po.status !== "CLOSED" && po.status !== "COMPLETED")
    return invalidStage();
  const vendorId = req.nextUrl.searchParams.get("vendorId") || null;
  const { orders } = await readRecap(poId);
  const products = summarizeProducts(
    orders
      .flatMap(({ items }) => items)
      .filter(({ product }) => !vendorId || product.vendorId === vendorId),
  );
  return ok({
    poId,
    vendorFilter: vendorId,
    products: products.map(
      ({ productId, name, vendorName, totalQty, breakdown }) => ({
        productId,
        name,
        vendorName,
        totalQty,
        variantBreakdown: breakdown.map(({ options, qty }) => ({
          selectedOptions: options,
          qty,
        })),
      }),
    ),
  });
}
