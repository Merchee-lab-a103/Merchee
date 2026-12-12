import type { NextRequest } from "next/server";
import { parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { requireSameOrigin } from "@/lib/po-workflow";
import { reviewVendor } from "@/lib/vendor-orders";

/** Hanya PIC pemilik PO yang bisa memberi ulasan; pembeli tidak. */
export async function POST(
  req: NextRequest,
  {
    params,
  }: RouteContext<"/api/pos/[poId]/vendor-orders/[vendorOrderId]/review">,
) {
  const { poId, vendorOrderId } = await params;
  const { session, po, errorResponse } = await requirePoOwner(poId);
  if (!session || !po) return errorResponse;
  const forbidden = requireSameOrigin(req);
  return forbidden ?? reviewVendor(poId, vendorOrderId, await parseBody(req));
}
