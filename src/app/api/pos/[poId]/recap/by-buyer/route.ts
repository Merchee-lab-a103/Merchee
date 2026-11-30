import { ok } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { invalidStage, readRecap, summarizeBuyers } from "@/lib/po-workflow";

export async function GET(
  _req: Request,
  { params }: RouteContext<"/api/pos/[poId]/recap/by-buyer">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (!po) return errorResponse;
  if (po.status !== "CLOSED" && po.status !== "COMPLETED")
    return invalidStage();
  return ok({ buyers: summarizeBuyers((await readRecap(poId)).orders) });
}
