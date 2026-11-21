import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok({
    poId,
    totalPending: 1,
    queue: [
      {
        id: "ord_01",
        buyerName: "Muhammad Garuda",
        subsectionName: "IT Development",
        totalAmount: 150000,
        proofImageUrl: "https://storage.merchee.id/proofs/sample-proof.jpg",
        uploadedAt: "2026-11-21T10:15:00+07:00",
      },
    ],
  });
}
