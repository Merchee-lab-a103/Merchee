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
    products: [
      {
        productId: "prd_01",
        name: "Kaos Panitia",
        vendorName: "Konveksi Sinar Jaya",
        totalQty: 164,
        variantBreakdown: [
          { Ukuran: "M", Lengan: "Pendek", qty: 50 },
          { Ukuran: "L", Lengan: "Pendek", qty: 74 },
          { Ukuran: "XL", Lengan: "Panjang", qty: 40 },
        ],
      },
    ],
  });
}
