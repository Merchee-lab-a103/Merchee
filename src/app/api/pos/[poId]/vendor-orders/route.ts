import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok([
    {
      id: "vo_01",
      poId,
      vendorName: "Konveksi Sinar Jaya",
      vendorType: "MAIN_VENDOR",
      sendStatus: "NOT_SENT",
      paymentStatus: "UNPAID",
      bankAccount: "BCA 1234567890 a.n. Sinar Jaya",
      totalCost: 7380000,
      dpAmount: 3690000,
      items: [{ productName: "Kaos Panitia", qty: 164, costPerPiece: 45000 }],
    },
  ]);
}
