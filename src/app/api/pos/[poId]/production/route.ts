import { ok } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { invalidStage } from "@/lib/po-workflow";
import { arrivalChecklist } from "@/lib/production";
import { prisma } from "@/lib/prisma";
import { allSent, getVendorOrders } from "@/lib/vendor-orders";

type Context = RouteContext<"/api/pos/[poId]/production">;

export async function GET(_req: Request, { params }: Context) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (!po) return errorResponse;
  if (po.status !== "CLOSED" && po.status !== "COMPLETED")
    return invalidStage();
  return prisma.$transaction(
    async (tx) => {
      const vendors = await getVendorOrders(tx, poId);
      return ok({
        poId,
        vendorOrders: vendors.result.map(({ view }) => view),
        allVendorsSent: allSent(vendors),
        arrivalChecklist: await arrivalChecklist(tx, poId),
        productionStartedAt: po.productionStartedAt,
        estimatedArrivalDate: po.estimatedArrivalDate,
      });
    },
    { isolationLevel: "RepeatableRead" },
  );
}
