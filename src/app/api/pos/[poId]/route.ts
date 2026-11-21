import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;

  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;

  return ok({
    id: poId,
    title: "Merch Staff COMPFEST 18",
    organizationName: "COMPFEST 18",
    targetType: "STAFF",
    status: "DRAFT",
    currentStep: 1,
    publicSlug: "merch-staff-compfest-18",
    schedule: {
      orderDeadline: "2026-11-28T23:59:00+07:00",
      sizeChangeDeadline: "2026-11-27T23:59:00+07:00",
      distributionDate: "2026-12-10",
      distributionLocation: "Sekretariat COMPFEST, Gedung Baru Fasilkom UI",
    },
    publishReadiness: {
      hasProductsOrPackages: true,
      hasSchedule: true,
      hasPaymentMethods: true,
      missingItems: [],
    },
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;

  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;

  const body = await parseBody<{ title?: string; currentStep?: number }>(req);
  return ok({ id: poId, ...body });
}
