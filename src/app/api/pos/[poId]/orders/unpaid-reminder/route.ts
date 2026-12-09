import { ok, fail } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";
import { requirePoOwner } from "@/lib/auth-session";
import { requireSameOrigin } from "@/lib/po-workflow";
import { lockPo, poCompleted } from "@/lib/po-lifecycle";
import {
  buyerEmail,
  mailEnabled,
  notificationDetails,
  reminderDay,
} from "@/lib/buyer-notifications";

type Context = RouteContext<"/api/pos/[poId]/orders/unpaid-reminder">;

export async function GET(_request: Request, { params }: Context) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  const unpaidOrders = await prisma.order.findMany({
    where: { poId, status: "UNPAID" },
    select: {
      id: true,
      buyer: { select: { name: true } },
      subsection: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  const today = reminderDay();
  const notifications = await prisma.buyerEmail.findMany({
    where: {
      key: { in: unpaidOrders.map((order) => `REMINDER:${order.id}:${today}`) },
    },
    select: { orderId: true, state: true, sentAt: true },
  });
  const byOrder = new Map(
    notifications.map((notification) => [notification.orderId, notification]),
  );
  const unpaidBuyers = unpaidOrders.map((order) => ({
    id: order.id,
    name: order.buyer.name,
    subsectionName: order.subsection?.name ?? "—",
    sentAt: byOrder.get(order.id)?.sentAt ?? null,
    state: byOrder.get(order.id)?.state ?? null,
  }));
  return ok({ poId, unpaidCount: unpaidBuyers.length, unpaidBuyers });
}

export async function POST(request: Request, { params }: Context) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  const forbidden = requireSameOrigin(request);
  if (forbidden) return forbidden;
  if (!mailEnabled())
    return fail("Email pengingat belum aktif.", 503, "MAIL_DISABLED");
  const body = await request.json().catch(() => null);
  if (
    !body ||
    Array.isArray(body) ||
    !(
      (body.all === true && body.orderId === undefined) ||
      (typeof body.orderId === "string" && body.all === undefined)
    )
  )
    return fail("Pilih pesanan atau ingatkan semua.");

  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId);
    if (!po) return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
    if (po.status === "COMPLETED") return poCompleted();
    const orders = await tx.order.findMany({
      where: {
        poId,
        status: "UNPAID",
        ...(body.all === true ? {} : { id: body.orderId }),
      },
      select: notificationDetails,
    });
    if (!orders.length && body.all !== true)
      return fail("Pesanan belum bayar tidak ditemukan.", 404, "NOT_FOUND");
    const now = new Date();
    let queued = 0;
    if (orders.length) {
      const data = orders.map((order) => buyerEmail(order, "REMINDER", now));
      queued = (await tx.buyerEmail.createMany({ data, skipDuplicates: true }))
        .count;
      queued += (
        await tx.buyerEmail.updateMany({
          where: { key: { in: data.map(({ key }) => key) }, state: "FAILED" },
          data: {
            state: "QUEUED",
            attempts: 0,
            leaseUntil: null,
            nextAttemptAt: now,
          },
        })
      ).count;
    }
    return ok({ queued, alreadyRequested: orders.length - queued });
  });
}
