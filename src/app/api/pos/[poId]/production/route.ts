import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok({
    poId,
    vendorOrders: [
      {
        id: "vo_01",
        vendorName: "Konveksi Sinar Jaya",
        productionStage: "Jahit & Sablon",
        estimatedArrivalDate: "2026-12-08",
        dpProofUrl: "https://storage.merchee.id/proofs/dp-vo01.jpg",
        finalProofUrl: null,
        paymentStatus: "DP_PAID",
      },
    ],
    arrivalChecklist: [
      {
        productId: "prd_01",
        name: "Kaos Panitia",
        promisedQty: 164,
        receivedQty: 164,
      },
    ],
  });
}
