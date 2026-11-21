import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok({
    poId,
    totalCashIn: 16895000,
    totalCashOut: 12645000,
    netProfit: 4250000,
    cashInDetails: [
      {
        itemName: "Paket Staff",
        soldQty: 133,
        unitPrice: 110000,
        total: 14630000,
      },
      {
        itemName: "Crewneck (Satuan)",
        soldQty: 23,
        unitPrice: 98478,
        total: 2265000,
      },
    ],
    cashOutDetails: [
      {
        vendorOrderId: "vo_01",
        vendorName: "Konveksi Sinar Jaya",
        itemsSummary: "164 Kaos, 23 Crewneck",
        total: 9200000,
        status: "PAID",
        proofUrl: "https://storage.merchee.id/proofs/final-vo01.jpg",
      },
    ],
  });
}
