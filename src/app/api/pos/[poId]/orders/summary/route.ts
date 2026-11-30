import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";
import { requirePoOwner } from "@/lib/auth-session";
import { paidStatuses } from "@/lib/po-workflow";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;

  // Get order counts by status
  const [allCount, pendingCount, paidCount, unpaidCount] = await Promise.all([
    prisma.order.count({ where: { poId } }),
    prisma.order.count({ where: { poId, status: "PENDING_VERIFICATION" } }),
    prisma.order.count({ where: { poId, status: { in: paidStatuses } } }),
    prisma.order.count({ where: { poId, status: "UNPAID" } }),
  ]);

  const totalOrders = allCount;
  const paidPercentage =
    totalOrders > 0 ? Math.round((paidCount / totalOrders) * 100) : 0;

  // Get subsection chips with unpaid counts
  const subsections = await prisma.subsection.findMany({
    where: { poId },
    select: {
      id: true,
      name: true,
      orders: {
        where: { status: "UNPAID" },
        select: { id: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const subsectionChips = subsections.map((sub) => {
    const unpaidCount = sub.orders.length;
    let badge: "ALL_PAID" | "WARNING" | "DANGER";
    if (unpaidCount === 0) badge = "ALL_PAID";
    else if (unpaidCount <= 3) badge = "WARNING";
    else badge = "DANGER";
    return {
      subsectionId: sub.id,
      name: sub.name,
      unpaidCount,
      badge,
    };
  });

  return ok({
    poId,
    counts: {
      ALL: totalOrders,
      PENDING_VERIFICATION: pendingCount,
      PAID: paidCount,
      UNPAID: unpaidCount,
    },
    paidPercentage,
    subsectionChips,
  });
}
