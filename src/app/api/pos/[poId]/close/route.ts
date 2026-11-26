import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";
import { requirePoOwner } from "@/lib/auth-session";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;

  const po = await prisma.preOrder.findUnique({
    where: { id: poId },
    select: { status: true },
  });

  if (!po) {
    return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
  }

  if (po.status !== "OPEN") {
    return fail(
      "PO hanya bisa ditutup saat status Dibuka.",
      409,
      "INVALID_STATUS",
    );
  }

  const closedAt = new Date();
  await prisma.preOrder.update({
    where: { id: poId },
    data: { status: "CLOSED", closedAt },
  });

  return ok({ id: poId, status: "CLOSED", closedAt: closedAt.toISOString() });
}
