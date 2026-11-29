import { fail, ok } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { getPoFinance } from "@/lib/po-finance";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: Request,
  { params }: RouteContext<"/api/pos/[poId]/finance">,
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;

  return prisma.$transaction(
    async (tx) => {
      const po = await tx.preOrder.findUnique({
        where: { id: poId },
        select: { status: true },
      });
      if (!po) return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
      if (po.status !== "CLOSED" && po.status !== "COMPLETED")
        return fail(
          "Keuangan tersedia setelah PO ditutup.",
          409,
          "INVALID_STATUS",
        );

      const finance = await getPoFinance(tx, poId);
      return ok(
        finance.missingCosts.length
          ? { ...finance, totalCashOut: null, netProfit: null }
          : finance,
      );
    },
    { isolationLevel: "RepeatableRead" },
  );
}
