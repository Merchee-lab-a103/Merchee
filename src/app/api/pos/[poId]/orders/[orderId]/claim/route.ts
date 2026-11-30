import type { NextRequest } from "next/server";
import { parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { requireSameOrigin } from "@/lib/po-workflow";
import { updateClaim } from "@/lib/distribution";

export async function PATCH(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/orders/[orderId]/claim">,
) {
  const { poId, orderId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  return updateClaim({ poId }, orderId, await parseBody(req));
}
