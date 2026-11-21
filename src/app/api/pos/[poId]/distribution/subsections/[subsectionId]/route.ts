import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string; subsectionId: string }> },
) {
  const { poId, subsectionId } = await params;
  return ok({
    poId,
    subsectionId,
    name: "IT Development",
    hrName: "Hasya Azzahra",
    hrWhatsapp: "6281234567890",
    shortages: [],
    members: [
      {
        orderId: "ord_01",
        buyerName: "Muhammad Garuda",
        packageSummary: "Paket Staff (Kaos L Pendek) + Tumbler",
        claimed: true,
      },
    ],
  });
}
