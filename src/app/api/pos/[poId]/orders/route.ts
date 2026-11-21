import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const { searchParams } = req.nextUrl;
  return ok({
    poId,
    filters: {
      status: searchParams.get("status"),
      subsectionId: searchParams.get("subsectionId"),
      search: searchParams.get("search"),
    },
    items: [
      {
        id: "ord_01",
        buyerName: "Muhammad Garuda",
        subsectionName: "IT Development",
        orderSummary: "Paket Staff (Kaos L Pendek) + 1 Tumbler",
        note: "ukuran diganti 22 Nov",
        totalAmount: 150000,
        status: "PENDING_VERIFICATION",
        proofImageUrl: "https://storage.merchee.id/proofs/sample-proof.jpg",
        uploadedAt: "2026-11-21T10:15:00+07:00",
      },
    ],
  });
}
