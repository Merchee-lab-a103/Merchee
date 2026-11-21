import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; vendorOrderId: string }> },
) {
  const { poId, vendorOrderId } = await params;
  const body = await parseBody<{ stars: number; review?: string }>(req);
  return ok(
    { poId, vendorOrderId, stars: body.stars, review: body.review ?? "" },
    201,
  );
}
