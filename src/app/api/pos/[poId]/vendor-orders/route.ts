import { ok } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { invalidStage } from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";
import { getVendorOrders } from "@/lib/vendor-orders";

export async function GET(
  _req: Request,
  { params }: RouteContext<"/api/pos/[poId]/vendor-orders">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (!po) return errorResponse;
  if (po.status !== "CLOSED" && po.status !== "COMPLETED")
    return invalidStage();
  const { result, missingAssignment } = await getVendorOrders(prisma, poId);
  return ok({ orders: result.map(({ view }) => view), missingAssignment });
}
