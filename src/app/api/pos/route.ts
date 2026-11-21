import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function GET() {
  return ok([
    {
      id: "po_01",
      organizationId: "org_01",
      organizationName: "COMPFEST 18",
      title: "Merch Staff COMPFEST 18",
      targetType: "STAFF",
      status: "OPEN",
      currentStep: 2,
      orderDeadline: "2026-11-28T23:59:00+07:00",
      stats: {
        totalOrders: 164,
        pendingVerification: 9,
        productCount: 5,
        packageCount: 1,
      },
    },
  ]);
}

export async function POST(req: NextRequest) {
  const body = await parseBody<{
    organizationId: string;
    title: string;
    targetType: "STAFF" | "GENERAL";
  }>(req);
  return ok(
    {
      id: "po_draft_01",
      ...body,
      status: "DRAFT",
      currentStep: 1,
    },
    201,
  );
}
