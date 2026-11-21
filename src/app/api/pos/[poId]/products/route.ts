import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok([
    {
      id: "prd_01",
      poId,
      name: "Kaos Panitia",
      price: 65000,
      imageUrl: null,
      designFileUrl: "https://storage.merchee.id/designs/kaos-compfest.pdf",
      variants: [
        {
          id: "var_01",
          typeName: "Ukuran",
          options: ["S", "M", "L", "XL", "XXL"],
        },
        { id: "var_02", typeName: "Lengan", options: ["Pendek", "Panjang"] },
      ],
      vendor: {
        vendorName: "Konveksi Sinar Jaya",
        vendorSource: "Konveksi",
        costPerPiece: 45000,
        sampleStatus: "ACCEPTED",
      },
    },
  ]);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const body = await parseBody(req);
  return ok({ id: "prd_new", poId, ...body }, 201);
}
