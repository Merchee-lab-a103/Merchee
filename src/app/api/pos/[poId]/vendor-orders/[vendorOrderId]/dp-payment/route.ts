import type { NextRequest } from "next/server";
import { parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { requireSameOrigin } from "@/lib/po-workflow";
import { payVendorDp } from "@/lib/vendor-orders";

/** Bayar DP / bayar penuh vendor setelah vendor menerima pesanan. */
export async function POST(
  req: NextRequest,
  {
    params,
  }: RouteContext<"/api/pos/[poId]/vendor-orders/[vendorOrderId]/dp-payment">,
) {
  const { poId, vendorOrderId } = await params;
  const { session, po, errorResponse } = await requirePoOwner(poId);
  if (!session || !po) return errorResponse;
  const forbidden = requireSameOrigin(req);
  return (
    forbidden ??
    payVendorDp(poId, vendorOrderId, session.user.id, await parseBody(req))
  );
}
