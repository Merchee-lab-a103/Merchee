import type { OrderStatus, PoStatus } from "@prisma/client";
import type { NextRequest } from "next/server";

import { fail, ok, parseBody } from "@/lib/api-stub";
import { requireAuth } from "@/lib/auth-session";
import {
  canChangeOrderOptions,
  hasEditableSize,
  isRecord,
  validateVariantOptions,
} from "@/lib/buyer-variants";
import { prisma } from "@/lib/prisma";

export async function PATCH(
  req: NextRequest,
  { params }: RouteContext<"/api/orders/[orderId]/options">,
) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse || !session) return errorResponse;
  const { orderId } = await params;
  const buyerId = session.user.id;
  const origin = req.headers.get("origin");
  if (
    origin &&
    origin !== new URL(process.env.BETTER_AUTH_URL || req.url).origin
  )
    return fail("Permintaan tidak diizinkan.", 403, "FORBIDDEN");

  const body = await parseBody<unknown>(req);
  const invalidItems = () =>
    fail("Pilih barang yang bisa diganti ukurannya.", 400, "INVALID_ITEMS");
  if (
    !isRecord(body) ||
    !Array.isArray(body.items) ||
    !body.items.length ||
    (body.revision !== null && typeof body.revision !== "string")
  )
    return invalidItems();

  const requested = new Map<string, unknown>();
  for (const item of body.items) {
    if (
      !isRecord(item) ||
      typeof item.orderItemId !== "string" ||
      requested.has(item.orderItemId)
    )
      return invalidItems();
    requested.set(item.orderItemId, item.selectedOptions);
  }

  return prisma.$transaction(async (tx) => {
    // Lock the PO before the order so close and fulfillment writes cannot
    // cross an accepted edit to the order's variants.
    const [po] = await tx.$queryRaw<
      { id: string; status: PoStatus; sizeChangeDeadline: Date | null }[]
    >`
      SELECT po."id", po."status"::text AS "status", po."sizeChangeDeadline"
      FROM "PreOrder" po JOIN "Order" o ON o."poId" = po."id"
      WHERE o."id" = ${orderId} AND o."buyerId" = ${buyerId}
      FOR SHARE OF po
    `;
    if (!po) return fail("Pesanan tidak ditemukan.", 404, "NOT_FOUND");

    const [order] = await tx.$queryRaw<
      { status: OrderStatus; optionsUpdatedAt: Date | null }[]
    >`
      SELECT "status"::text AS "status", "optionsUpdatedAt" FROM "Order"
      WHERE "id" = ${orderId} AND "buyerId" = ${buyerId} AND "poId" = ${po.id}
      FOR UPDATE
    `;
    if (!order) return fail("Pesanan tidak ditemukan.", 404, "NOT_FOUND");

    const closed = () =>
      fail(
        "Ganti ukuran sudah tidak tersedia untuk pesanan ini.",
        409,
        "SIZE_CHANGE_CLOSED",
      );
    if (!canChangeOrderOptions(order.status, po)) return closed();

    const lines = await tx.orderItem.findMany({
      where: {
        id: { in: Array.from(requested.keys()) },
        orderId,
        product: { poId: po.id },
      },
      select: {
        id: true,
        selectedOptions: true,
        product: {
          select: { variants: { select: { typeName: true, options: true } } },
        },
      },
    });
    if (lines.length !== requested.size) return invalidItems();

    const items = [];
    const changed = [];
    for (const line of lines) {
      if (!hasEditableSize(line.product.variants)) return invalidItems();
      const selection = validateVariantOptions(
        line.product.variants,
        requested.get(line.id),
      );
      if (!selection)
        return fail(
          "Pilih semua varian yang tersedia untuk barang kamu.",
          400,
          "INVALID_VARIANTS",
        );

      const current = isRecord(line.selectedOptions)
        ? line.selectedOptions
        : {};
      const item = {
        orderItemId: line.id,
        selectedOptions: { ...current, ...selection },
      };
      items.push(item);
      if (
        Object.entries(selection).some(
          ([name, option]) => current[name] !== option,
        )
      )
        changed.push(item);
    }

    const revision = order.optionsUpdatedAt?.toISOString() ?? null;
    if (!changed.length)
      return ok({ orderId, optionsUpdatedAt: revision, items });
    if (body.revision !== revision)
      return fail(
        "Ukuran pesanan sudah berubah. Buka ulang untuk melihat pilihan terbaru.",
        409,
        "OPTIONS_CHANGED",
      );

    const now = Date.now();
    if (!canChangeOrderOptions(order.status, po, now)) return closed();
    const optionsUpdatedAt = new Date(
      Math.max(now, (order.optionsUpdatedAt?.getTime() ?? 0) + 1),
    );
    await tx.order.update({
      where: { id: orderId },
      data: { optionsUpdatedAt },
    });
    for (const { orderItemId, selectedOptions } of changed) {
      await tx.orderItem.update({
        where: { id: orderItemId, orderId },
        data: { selectedOptions },
      });
    }
    return ok({ orderId, optionsUpdatedAt, items });
  });
}
