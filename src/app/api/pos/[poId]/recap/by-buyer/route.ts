import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const vendorId = req.nextUrl.searchParams.get("vendorId");
  return ok({
    poId,
    vendorFilter: vendorId,
    buyers: [
      {
        orderId: "ord_01",
        buyerName: "Muhammad Garuda",
        subsectionName: "IT Development",
        items: ["Kaos Panitia (L, Pendek)", "Tumbler"],
      },
    ],
  });
}
