import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ accessToken: string }> },
) {
  const { accessToken } = await params;
  return ok({
    accessToken,
    poTitle: "Merch Staff COMPFEST 18",
    subsectionName: "IT Development",
    picName: "Joachim Susatiyo",
    picWhatsapp: "628111222333",
    distributionDate: "2026-12-10",
    distributionLocation: "Sekretariat COMPFEST",
    receivedConfirmed: false,
    packageSummary: [{ name: "Paket Staff", qty: 12 }],
    members: [
      {
        orderId: "ord_01",
        buyerName: "Muhammad Garuda",
        items: "Kaos L Pendek, Tumbler",
        claimed: false,
      },
    ],
  });
}
