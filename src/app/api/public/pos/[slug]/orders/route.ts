import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";

import { fail, ok, parseBody } from "@/lib/api-stub";
import { requireAuth } from "@/lib/auth-session";
import { getBuyerCatalog, validateBuyerOrder } from "@/lib/buyer-orders";
import { prisma } from "@/lib/prisma";

const orderResult = { id: true, status: true, totalAmount: true } as const;

export async function POST(
  req: NextRequest,
  { params }: RouteContext<"/api/public/pos/[slug]/orders">,
) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse || !session) return errorResponse;

  const { slug } = await params;
  const buyerId = session.user.id;
  const body = await parseBody<unknown>(req);

  try {
    return await prisma.$transaction(async (tx) => {
      // Hold the PO against an overlapping write to its status or deadline.
      // A shared lock still allows different buyers to check out concurrently.
      const [po] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "PreOrder"
        WHERE "publicSlug" = ${slug} AND "status" <> 'DRAFT'
        FOR SHARE
      `;
      if (!po) return fail("PO tidak ditemukan.", 404, "NOT_FOUND");

      const existing = await tx.order.findUnique({
        where: { poId_buyerId: { poId: po.id, buyerId } },
        select: orderResult,
      });
      if (existing) return ok(existing);

      const catalog = await getBuyerCatalog(slug, tx);
      if (!catalog?.open) return fail("PO sudah ditutup.", 409, "PO_CLOSED");
      if (catalog.targetType !== "STAFF") {
        return fail(
          "Pemesanan untuk PO ini belum tersedia.",
          409,
          "TARGET_NOT_SUPPORTED",
        );
      }

      const order = validateBuyerOrder(catalog, body);
      if (order.error !== undefined) return fail(order.error, 400, order.code);

      const { items, ...data } = order;
      const created = await tx.order.create({
        data: {
          ...data,
          poId: po.id,
          buyerId,
          status: "UNPAID",
          items: { create: items },
          statusHistory: { create: { status: "UNPAID" } },
        },
        select: orderResult,
      });
      return ok(created, 201);
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existing = await prisma.order.findFirst({
        where: { buyerId, po: { publicSlug: slug } },
        select: orderResult,
      });
      if (existing) return ok(existing);
    }
    throw error;
  }
}
