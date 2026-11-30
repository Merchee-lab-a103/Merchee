import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";
import { requirePoOwner } from "@/lib/auth-session";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const { session, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !session) return errorResponse!;

  const closedAt = new Date();
  const { count } = await prisma.preOrder.updateMany({
    where: { id: poId, picId: session.user.id, status: "OPEN" },
    data: { status: "CLOSED", closedAt, currentStep: 3 },
  });

  if (count === 0) {
    return fail(
      "PO hanya bisa ditutup saat status Dibuka.",
      409,
      "INVALID_STATUS",
    );
  }

  return ok({ id: poId, status: "CLOSED", closedAt: closedAt.toISOString() });
}
