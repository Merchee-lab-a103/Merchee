import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok({
    poId,
    completedSubsections: 3,
    totalSubsections: 8,
    claimedMembers: 98,
    totalMembers: 164,
    subsections: [
      {
        id: "sub_01",
        name: "IT Development",
        hrName: "Hasya Azzahra",
        hrWhatsapp: "6281234567890",
        status: "COMPLETED",
        shortageCount: 0,
        claimedCount: 12,
        totalCount: 12,
      },
    ],
  });
}
