import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";
import { requirePoOwner } from "@/lib/auth-session";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;

  const orders = await prisma.order.findMany({
    where: {
      poId,
      status: "PENDING_VERIFICATION",
    },
    include: {
      buyer: { select: { id: true, name: true } },
      subsection: { select: { id: true, name: true } },
      paymentMethod: {
        select: { providerCode: true, accountNumber: true, accountName: true },
      },
    },
    orderBy: { proofUploadedAt: "asc" },
  });

  const queue = orders.map((order) => ({
    id: order.id,
    buyerName: order.buyer.name,
    subsectionName: order.subsection?.name ?? "—",
    totalAmount: order.totalAmount,
    proofImageUrl: order.proofImageUrl,
    uploadedAt: order.proofUploadedAt?.toISOString(),
    paymentMethod: order.paymentMethod
      ? {
          providerCode: order.paymentMethod.providerCode,
          accountNumber: order.paymentMethod.accountNumber,
          accountName: order.paymentMethod.accountName,
        }
      : null,
  }));

  return ok({
    poId,
    totalPending: queue.length,
    queue,
  });
}
