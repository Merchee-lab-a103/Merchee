import { NextRequest } from "next/server";
import { ok, fail, parseBody } from "@/lib/api-stub";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; orderId: string }> },
) {
  const { poId, orderId } = await params;
  const body = await parseBody<{
    action: "APPROVE" | "REJECT";
    rejectionReason?: string;
  }>(req);

  if (body.action === "REJECT" && !body.rejectionReason?.trim()) {
    return fail("Isi alasan penolakan.");
  }

  return ok({
    poId,
    orderId,
    status: body.action === "APPROVE" ? "PAID" : "REJECTED",
    rejectionReason: body.action === "REJECT" ? body.rejectionReason : null,
  });
}
