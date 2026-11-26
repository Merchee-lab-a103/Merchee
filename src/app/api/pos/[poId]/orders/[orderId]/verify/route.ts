import { NextRequest } from "next/server";
import { ok, fail, parseBody } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";
import { requirePoOwner } from "@/lib/auth-session";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; orderId: string }> },
) {
  const { poId, orderId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;

  const body = await parseBody<{
    action: "APPROVE" | "REJECT";
    rejectionReason?: string;
  }>(req);

  if (body.action === "REJECT" && !body.rejectionReason?.trim()) {
    return fail("Isi alasan penolakan.");
  }

  // Verify order exists and belongs to this PO
  const order = await prisma.order.findFirst({
    where: { id: orderId, poId },
  });

  if (!order) {
    return fail("Pesanan tidak ditemukan.", 404, "NOT_FOUND");
  }

  if (order.status !== "PENDING_VERIFICATION") {
    return fail(
      "Pesanan tidak dalam status menunggu verifikasi.",
      409,
      "INVALID_STATUS",
    );
  }

  const newStatus = body.action === "APPROVE" ? "PAID" : "REJECTED";

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: orderId },
      data: {
        status: newStatus,
        rejectionReason: body.action === "REJECT" ? body.rejectionReason : null,
      },
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId,
        status: newStatus,
        note: body.action === "REJECT" ? body.rejectionReason : undefined,
      },
    });
  });

  return ok({
    poId,
    orderId,
    status: newStatus,
    rejectionReason: body.action === "REJECT" ? body.rejectionReason : null,
  });
}
