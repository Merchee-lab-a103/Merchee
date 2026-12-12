import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api-stub";
import { requirePic, requirePoOwner } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import type { DirectoryVendor, QuoteRequest } from "@/lib/vendor-directory";
import { rejectedOrderIds } from "@/lib/vendor-portal-link";
import type { Offer, ProductRule } from "@/modules/vendor/model";

const statePriority: Record<QuoteRequest["state"], number> = {
  SENT: 0,
  OPEN: 1,
  REJECTED: 2,
};

/**
 * Direktori vendor untuk PIC: vendor terdaftar di portal + rating dari ulasan PIC.
 * Dengan `?po=&product=`, ikut status penawaran dan vendor terpilih untuk barang itu.
 */
export async function GET(req: NextRequest) {
  const poId = req.nextUrl.searchParams.get("po");
  const productId = req.nextUrl.searchParams.get("product");
  let context = null;
  let selectedUserId: string | null = null;
  if (poId || productId) {
    if (!poId || !productId) return fail("PO dan barang wajib diisi.");
    const { po, errorResponse } = await requirePoOwner(poId);
    if (!po) return errorResponse;
    const product = await prisma.product.findFirst({
      where: { id: productId, poId },
      select: { name: true, vendor: { select: { userId: true } } },
    });
    if (!product) return fail("Barang tidak ditemukan.", 404, "NOT_FOUND");
    selectedUserId = product.vendor?.userId ?? null;
    context = {
      poId,
      poTitle: po.title,
      poStatus: po.status,
      productId,
      productName: product.name,
      distributionDate: po.distributionDate,
      vendorRejected:
        po.status === "CLOSED" &&
        (await rejectedOrderIds(prisma, poId, productId)).length > 0,
    };
  } else {
    const { errorResponse } = await requirePic();
    if (errorResponse) return errorResponse;
  }

  const profiles = await prisma.portalVendorProfile.findMany({
    select: {
      userId: true,
      name: true,
      city: true,
      capacity: true,
      closedDates: true,
      products: true,
    },
  });
  const ids = profiles.map((p) => p.userId);
  // shortcut: rating dihitung di sini dari semua ulasan; pindah ke agregat SQL kalau ulasan sudah ribuan.
  const [reviews, done, quotes] = await Promise.all([
    prisma.vendorReview.findMany({
      where: { vendorOrder: { vendor: { userId: { in: ids } } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        stars: true,
        review: true,
        vendorOrder: { select: { vendor: { select: { userId: true } } } },
      },
    }),
    prisma.portalVendorOrder.groupBy({
      by: ["ownerId"],
      where: { ownerId: { in: ids }, state: "DONE" },
      _count: { _all: true },
    }),
    context
      ? prisma.portalVendorQuote.findMany({
          where: { poId: context.poId, productId: context.productId },
          select: {
            id: true,
            ownerId: true,
            state: true,
            offer: true,
            rejectReason: true,
          },
        })
      : [],
  ]);

  const vendors: DirectoryVendor[] = profiles.map((p) => {
    const own = reviews.filter(
      (r) => r.vendorOrder.vendor?.userId === p.userId,
    );
    const request = quotes
      .filter((q) => q.ownerId === p.userId && q.state in statePriority)
      .map((q) => ({
        id: q.id,
        state: q.state as QuoteRequest["state"],
        offer: (q.offer as Offer | null) ?? null,
        rejectReason: q.rejectReason,
      }))
      .sort((a, b) => statePriority[a.state] - statePriority[b.state])[0];
    return {
      id: p.userId,
      name: p.name,
      city: p.city,
      doneOrders: done.find((d) => d.ownerId === p.userId)?._count._all ?? 0,
      rating: own.length
        ? Math.round(
            (own.reduce((sum, r) => sum + r.stars, 0) / own.length) * 10,
          ) / 10
        : null,
      reviewCount: own.length,
      excerpt: own.find((r) => r.review?.trim())?.review?.trim() ?? null,
      capacity: p.capacity,
      closedDates: p.closedDates as string[],
      items: (p.products as unknown as ProductRule[])
        .filter((rule) => rule.enabled)
        .map(({ name, minimum, price, days }) => ({
          name,
          minimum,
          price,
          days,
        })),
      request: request ?? null,
      selected: p.userId === selectedUserId,
    };
  });
  return ok({ context, vendors });
}
