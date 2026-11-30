import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";
import { requirePoOwner } from "@/lib/auth-session";
import { paidStatuses } from "@/lib/po-workflow";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;

  const { searchParams } = req.nextUrl;
  const statusFilter = searchParams.get("status");
  const subsectionIdFilter = searchParams.get("subsectionId");
  const search = searchParams.get("search");

  const where: Record<string, unknown> = { poId };

  if (statusFilter && statusFilter !== "ALL") {
    if (statusFilter === "UNPAID") {
      where.status = "UNPAID";
    } else if (statusFilter === "PENDING_VERIFICATION") {
      where.status = "PENDING_VERIFICATION";
    } else if (statusFilter === "PAID") {
      where.status = { in: paidStatuses };
    } else if (statusFilter === "REJECTED") {
      where.status = "REJECTED";
    }
  }

  if (subsectionIdFilter) {
    where.subsectionId = subsectionIdFilter;
  }

  if (search) {
    where.buyer = { name: { contains: search, mode: "insensitive" } };
  }

  const orders = await prisma.order.findMany({
    where,
    include: {
      buyer: { select: { id: true, name: true } },
      subsection: { select: { id: true, name: true } },
      paymentMethod: {
        select: { providerCode: true, accountNumber: true, accountName: true },
      },
      items: {
        include: {
          product: { select: { id: true, name: true } },
          package: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const items = orders.map((order) => {
    const packageItems = order.items.filter((item) => item.packageId);
    const singleItems = order.items.filter((item) => !item.packageId);

    const packageParts = packageItems.map((item) => {
      const options = item.selectedOptions as Record<string, string>;
      const optionStr =
        Object.values(options).length > 0
          ? ` (${Object.values(options).join(" ")})`
          : "";
      return `${item.package?.name}${optionStr}`;
    });

    const singleParts = singleItems.map((item) => {
      const options = item.selectedOptions as Record<string, string>;
      const optionStr =
        Object.values(options).length > 0
          ? ` (${Object.values(options).join(" ")})`
          : "";
      return `${item.quantity} ${item.product.name}${optionStr}`;
    });

    const orderSummary = [...packageParts, ...singleParts].join(" + ");

    return {
      id: order.id,
      buyerName: order.buyer.name,
      subsectionName: order.subsection?.name ?? "—",
      orderSummary,
      note: order.optionsUpdatedAt ? "ukuran diganti" : undefined,
      totalAmount: order.totalAmount,
      status: order.status,
      proofImageUrl: order.proofImageUrl ?? null,
      uploadedAt: order.proofUploadedAt?.toISOString() ?? null,
    };
  });

  return ok({
    poId,
    filters: {
      status: statusFilter,
      subsectionId: subsectionIdFilter,
      search,
    },
    items,
  });
}
