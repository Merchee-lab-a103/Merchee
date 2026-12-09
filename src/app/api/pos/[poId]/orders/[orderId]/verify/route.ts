import { NextRequest } from "next/server";
import { ok, fail, parseBody } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";
import { requirePoOwner } from "@/lib/auth-session";
import { lockPo, poCompleted } from "@/lib/po-lifecycle";
import { requireSameOrigin } from "@/lib/po-workflow";
import type { OrderStatus } from "@prisma/client";
import { queueBuyerStatus } from "@/lib/buyer-notifications";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; orderId: string }> },
) {
  const { poId, orderId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;

  const body = await parseBody<{
    action?: unknown;
    rejectionReason?: unknown;
  } | null>(req);
  if (body?.action !== "APPROVE" && body?.action !== "REJECT")
    return fail("Tindakan verifikasi tidak valid.");

  const reason =
    typeof body.rejectionReason === "string" ? body.rejectionReason.trim() : "";
  if (body.action === "REJECT" && !reason) {
    return fail("Isi alasan penolakan.");
  }

  const newStatus = body.action === "APPROVE" ? "PAID" : "REJECTED";
  const rejectionReason = newStatus === "REJECTED" ? reason : null;

  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId);
    if (!po) return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
    if (po.status === "COMPLETED") return poCompleted();
    const state = await tx.preOrder.findUniqueOrThrow({
      where: { id: poId },
      select: { currentStep: true, productionStartedAt: true },
    });
    const history: OrderStatus[] = [newStatus];
    if (newStatus === "PAID" && po.status === "CLOSED") {
      if (state.currentStep >= 4) history.push("SENT_TO_VENDOR");
      if (state.productionStartedAt) history.push("IN_PRODUCTION");
      if (state.currentStep >= 5) history.push("READY_FOR_PICKUP");
    }
    const status = history.at(-1)!;
    const { count } = await tx.order.updateMany({
      where: { id: orderId, poId, status: "PENDING_VERIFICATION" },
      data: { status, rejectionReason },
    });
    if (!count) {
      if (
        !(await tx.order.findUnique({
          where: { id: orderId, poId },
          select: { id: true },
        }))
      )
        return fail("Pesanan tidak ditemukan.", 404, "NOT_FOUND");
      return fail(
        "Pesanan tidak dalam status menunggu verifikasi.",
        409,
        "INVALID_STATUS",
      );
    }

    await tx.orderStatusHistory.createMany({
      data: history.map((entry) => ({
        orderId,
        status: entry,
        note: rejectionReason,
      })),
    });
    const notification = body.action === "APPROVE" ? "APPROVED" : "REJECTED";
    await queueBuyerStatus(
      tx,
      [orderId],
      status === "READY_FOR_PICKUP" ? [notification, "PICKUP"] : [notification],
    );
    return ok({ poId, orderId, status, rejectionReason });
  });
}
