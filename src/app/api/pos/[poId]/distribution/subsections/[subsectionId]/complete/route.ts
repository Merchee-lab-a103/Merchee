import { requirePoOwner } from "@/lib/auth-session";
import { requireSameOrigin } from "@/lib/po-workflow";
import { recordReceipt } from "@/lib/distribution";

export async function PATCH(
  req: Request,
  {
    params,
  }: RouteContext<"/api/pos/[poId]/distribution/subsections/[subsectionId]/complete">,
) {
  const { poId, subsectionId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  return recordReceipt({ poId, subsectionId });
}
