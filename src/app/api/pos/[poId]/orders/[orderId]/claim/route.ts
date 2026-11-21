import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; orderId: string }> },
) {
  const { poId, orderId } = await params;
  const body = await parseBody<{ claimed: boolean }>(req);
  return ok({
    poId,
    orderId,
    claimed: body.claimed ?? true,
    orderStatus: body.claimed ? "PICKED_UP" : "READY_FOR_PICKUP",
  });
}
