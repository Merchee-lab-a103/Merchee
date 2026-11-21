import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; vendorOrderId: string }> },
) {
  const { poId, vendorOrderId } = await params;
  const body = await parseBody<{
    stageName: string;
    estimatedArrivalDate?: string;
  }>(req);
  return ok({ poId, vendorOrderId, ...body });
}
