import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import { publishReadiness } from "@/lib/po-api";

export async function POST(
  _req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/publish">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (po.status !== "DRAFT")
    return fail(
      "Hanya PO draft yang dapat dipublikasikan.",
      409,
      "PO_NOT_EDITABLE",
    );
  const loaded = await prisma.preOrder.findUniqueOrThrow({
    where: { id: poId },
    include: {
      _count: {
        select: {
          products: true,
          packages: true,
          paymentMethods: true,
          subsections: true,
        },
      },
    },
  });
  const readiness = publishReadiness(loaded);
  if (readiness.missingItems.length)
    return fail("PO belum siap dipublikasikan.", 409, "PUBLISH_NOT_READY", {
      missingItems: readiness.missingItems,
    });
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!baseUrl)
    return fail(
      "NEXT_PUBLIC_APP_URL belum dikonfigurasi.",
      500,
      "CONFIGURATION_ERROR",
    );
  const updated = await prisma.preOrder.update({
    where: { id: poId },
    data: { status: "OPEN", publishedAt: new Date(), currentStep: 2 },
  });
  return ok({
    id: updated.id,
    status: updated.status,
    publicSlug: updated.publicSlug,
    publicUrl: `${baseUrl.replace(/\/$/, "")}/po/${updated.publicSlug}`,
  });
}
