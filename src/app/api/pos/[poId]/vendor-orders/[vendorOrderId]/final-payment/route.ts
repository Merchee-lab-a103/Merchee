import type { NextRequest } from "next/server";
import { parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { requireSameOrigin } from "@/lib/po-workflow";
import { payVendor } from "@/lib/vendor-orders";

export async function POST(
  req: NextRequest,
  {
    params,
  }: RouteContext<"/api/pos/[poId]/vendor-orders/[vendorOrderId]/final-payment">,
) {
  const { poId, vendorOrderId } = await params;
  const { session, po, errorResponse } = await requirePoOwner(poId);
  if (!session || !po) return errorResponse;
  const forbidden = requireSameOrigin(req);
  return (
    forbidden ??
    payVendor(poId, vendorOrderId, session.user.id, await parseBody(req))
  );
}
