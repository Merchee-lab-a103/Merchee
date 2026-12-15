import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { isRecord } from "@/lib/buyer-variants";
import { getPoFinance } from "@/lib/po-finance";
import { lockPo } from "@/lib/po-lifecycle";
import { prisma } from "@/lib/prisma";
import { getVendorOrders, unpaidVendors } from "@/lib/vendor-orders";

export async function POST(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/complete">,
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  const origin = req.headers.get("origin");
  if (
    origin &&
    origin !== new URL(process.env.BETTER_AUTH_URL || req.url).origin
  )
    return fail("Permintaan tidak diizinkan.", 403, "FORBIDDEN");

  const raw = await req.text();
  let body: unknown;
  try {
    body = raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return fail("Permintaan penyelesaian PO tidak valid.");
  }
  if (
    !isRecord(body) ||
    (body.confirmOutstandingPayments !== undefined &&
      typeof body.confirmOutstandingPayments !== "boolean")
  )
    return fail("Konfirmasi pembayaran harus berupa boolean.");

  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId, true);
    if (!po) return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
    if (po.status !== "CLOSED" && po.status !== "COMPLETED")
      return fail(
        "PO harus ditutup sebelum diselesaikan.",
        409,
        "INVALID_STATUS",
      );

    const finance = await getPoFinance(tx, poId);
    let { completedAt } = po;
    if (po.status === "CLOSED") {
      // Sama dengan Keuangan di stepper: PO staff setelah semua bidang selesai,
      // PO umum setelah barang dicatat datang.
      const { currentStep, targetType } = await tx.preOrder.findUniqueOrThrow({
        where: { id: poId },
        select: { currentStep: true, targetType: true },
      });
      if (currentStep < (targetType === "GENERAL" ? 5 : 6))
        return fail(
          "Selesaikan pembagian dulu sebelum menyelesaikan PO.",
          409,
          "DISTRIBUTION_INCOMPLETE",
        );
      if (finance.missingCosts.length)
        return fail(
          "Lengkapi modal barang sebelum menyelesaikan PO.",
          409,
          "PO_COSTS_MISSING",
          {
            products: finance.missingCosts,
          },
        );

      const unpaid = unpaidVendors(await getVendorOrders(tx, poId));
      if (unpaid.length)
        return fail(
          "Lunasi pembayaran vendor sebelum menyelesaikan PO.",
          409,
          "VENDOR_UNPAID",
          { vendors: unpaid.map(({ id, vendorName }) => ({ id, vendorName })) },
        );

      const { buyers, vendors, missingVendors } = finance.outstandingPayments;
      if (
        body.confirmOutstandingPayments !== true &&
        (vendors.length ||
          missingVendors.length ||
          Object.values(buyers).some((count) => count > 0))
      )
        return fail(
          "Konfirmasi pembayaran yang belum selesai.",
          409,
          "COMPLETION_CONFIRMATION_REQUIRED",
          {
            outstandingPayments: finance.outstandingPayments,
          },
        );

      completedAt = new Date();
      await tx.preOrder.update({
        where: { id: poId },
        data: { status: "COMPLETED", completedAt, currentStep: 6 },
      });
    }

    return ok({
      id: poId,
      status: "COMPLETED",
      completedAt: completedAt?.toISOString() ?? null,
      summary: {
        netProfit: finance.missingCosts.length ? null : finance.netProfit,
        totalOrders: finance.totalOrders,
        totalSubsections: finance.totalSubsections,
        durationDays:
          po.publishedAt && completedAt
            ? Math.max(
                0,
                Math.floor(
                  (completedAt.getTime() - po.publishedAt.getTime()) /
                    86_400_000,
                ),
              )
            : null,
      },
    });
  });
}
