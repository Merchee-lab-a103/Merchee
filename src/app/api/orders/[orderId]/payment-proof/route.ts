import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";
import { requireOrderOwner } from "@/lib/auth-session";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ orderId: string }> },
) {
  const { orderId } = await params;

  const { errorResponse } = await requireOrderOwner(orderId);
  if (errorResponse) return errorResponse;

  const body = await parseBody<{
    paymentMethodId: string;
    proofImageUrl: string;
  }>(req);
  return ok({
    orderId,
    status: "PENDING_VERIFICATION",
    uploadedAt: new Date().toISOString(),
    ...body,
  });
}
