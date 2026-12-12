import type { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { invalidStage, requireSameOrigin } from "@/lib/po-workflow";
import { arrivalChecklist, startProduction } from "@/lib/production";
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
      // WhatsApp vendor untuk "Chat vendor": data vendor, lalu profil portalnya.
      const owners = vendors.result.flatMap(
        ({ group }) => group.lines[0]?.product.vendor?.userId ?? [],
      );
      const profiles = await tx.portalVendorProfile.findMany({
        where: { userId: { in: owners } },
        select: { userId: true, whatsapp: true },
      });
      return ok({
        poId,
        vendorOrders: vendors.result.map(({ view, group }) => {
          const vendor = group.lines[0]?.product.vendor;
          return {
            ...view,
            whatsapp:
              vendor?.whatsapp ??
              profiles.find((p) => p.userId === vendor?.userId)?.whatsapp ??
              null,
          };
        }),
        allVendorsSent: allSent(vendors),
        arrivalChecklist: await arrivalChecklist(tx, poId),
        productionStartedAt: po.productionStartedAt,
        estimatedArrivalDate: po.estimatedArrivalDate,
      });
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function POST(req: NextRequest, { params }: Context) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  const forbidden = requireSameOrigin(req);
  return forbidden ?? startProduction(poId, await req.json().catch(() => null));
}
