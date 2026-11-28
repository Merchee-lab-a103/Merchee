import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";
import { requirePoOwner } from "@/lib/auth-session";
import { toLocalInput } from "@/lib/format";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;

  const po = await prisma.preOrder.findUnique({
    where: { id: poId },
    select: { title: true, publicSlug: true, orderDeadline: true },
  });

  if (!po) {
    return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
  }

  const unpaidOrders = await prisma.order.findMany({
    where: { poId, status: "UNPAID" },
    include: {
      buyer: { select: { id: true, name: true } },
      subsection: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  const deadlineStr = po.orderDeadline
    ? toLocalInput(po.orderDeadline.toISOString()).replace("T", " pukul ")
    : "batas waktu";

  const baseUrl = (
    process.env.BETTER_AUTH_URL ?? new URL(_req.url).origin
  ).replace(/\/$/, "");
  const baseTemplate = `Halo! Jangan lupa selesaikan pembayaran PO ${po.title} sebelum ${deadlineStr} di ${baseUrl}/po/${po.publicSlug}`;

  const unpaidBuyers = unpaidOrders.map((order) => ({
    id: order.id,
    name: order.buyer.name,
    subsectionName: order.subsection?.name ?? "—",
  }));

  const bulkTemplate =
    unpaidBuyers.length > 0
      ? `${baseTemplate}\n\nBelum bayar:\n${unpaidBuyers.map((b) => `- ${b.name} (${b.subsectionName})`).join("\n")}`
      : baseTemplate;

  return ok({
    poId,
    unpaidCount: unpaidBuyers.length,
    unpaidBuyers,
    reminderTemplate: baseTemplate,
    bulkReminderTemplate: bulkTemplate,
  });
}
