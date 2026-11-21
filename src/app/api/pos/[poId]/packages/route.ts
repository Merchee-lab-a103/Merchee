import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok([
    {
      id: "pkg_01",
      poId,
      name: "Paket Staff",
      packagePrice: 110000,
      originalPrice: 130000,
      savings: 20000,
      products: [
        { id: "prd_01", name: "Kaos Panitia", price: 65000 },
        { id: "prd_02", name: "Lanyard & ID Card", price: 25000 },
        { id: "prd_03", name: "Tumbler", price: 40000 },
      ],
    },
  ]);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const body = await parseBody(req);
  return ok({ id: "pkg_new", poId, ...body }, 201);
}
