// file: src/app/api/pos/[poId]/products/[productId]/vendor/route.ts
import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; productId: string }> },
) {
  const { poId, productId } = await params;
  const body = await parseBody<{
    vendorName: string;
    vendorSource: string;
    costPerPiece: number;
    sampleStatus: "ACCEPTED" | "WAITING";
  }>(req);
  return ok({ poId, productId, ...body });
}
