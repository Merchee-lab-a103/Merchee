import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok({
    poId,
    counts: { ALL: 164, PENDING_VERIFICATION: 9, PAID: 133, UNPAID: 22 },
    paidPercentage: 81,
    subsectionChips: [
      {
        subsectionId: "sub_01",
        name: "IT Development",
        unpaidCount: 0,
        badge: "ALL_PAID",
      },
      {
        subsectionId: "sub_02",
        name: "Visual Design",
        unpaidCount: 2,
        badge: "WARNING",
      },
      {
        subsectionId: "sub_03",
        name: "Human Resources",
        unpaidCount: 5,
        badge: "DANGER",
      },
    ],
  });
}
