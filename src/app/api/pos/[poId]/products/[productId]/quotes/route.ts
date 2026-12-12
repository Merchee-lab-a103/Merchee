import type { NextRequest } from "next/server";

import { fail, ok, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { isRecord } from "@/lib/buyer-variants";
import {
  poNotEditable,
  validNonEmptyString,
  validPositiveInt,
} from "@/lib/po-api";
import { lockPo, poCompleted } from "@/lib/po-lifecycle";
import { requireSameOrigin } from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";
import { copyAsset, rejectedOrderIds } from "@/lib/vendor-portal-link";
import { jakartaDay, validDate, type Item } from "@/modules/vendor/model";

/** Minta penawaran barang PO ke satu vendor portal; muncul di menu Penawaran vendor. */
export async function POST(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/products/[productId]/quotes">,
) {
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  const { poId, productId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (!po) return errorResponse;

  const body = await parseBody<unknown>(req);
  if (
    !isRecord(body) ||
    !validNonEmptyString(body.vendorId) ||
    !validPositiveInt(body.quantity) ||
    body.quantity > 2_147_483_647 ||
    !validDate(body.dueDate) ||
    body.dueDate <= jakartaDay()
  )
    return fail("Isi jumlah dan tanggal sampai yang valid.");
  const { vendorId, quantity, dueDate } = body;

  return prisma.$transaction(async (tx) => {
    const locked = await lockPo(tx, poId);
    if (!locked) return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
    if (locked.status === "COMPLETED") return poCompleted();
    // Vendor per barang hanya bisa diganti selama PO masih draf, atau setelah
    // ditutup kalau vendor lamanya menolak pesanan.
    if (
      locked.status !== "DRAFT" &&
      !(
        locked.status === "CLOSED" &&
        (await rejectedOrderIds(tx, poId, productId)).length
      )
    )
      return poNotEditable();
    const [product, vendor] = await Promise.all([
      tx.product.findFirst({
        where: { id: productId, poId },
        select: {
          name: true,
          designFileUrl: true,
          variants: { select: { options: true } },
        },
      }),
      tx.portalVendorProfile.findUnique({
        where: { userId: vendorId },
        select: { userId: true },
      }),
    ]);
    if (!product) return fail("Barang tidak ditemukan.", 404, "NOT_FOUND");
    if (!vendor) return fail("Vendor tidak ditemukan.", 404, "NOT_FOUND");

    const where = { poId, productId, ownerId: vendorId };
    // Permintaan yang masih berjalan dipakai lagi, supaya vendor tidak dapat dobel.
    const active = await tx.portalVendorQuote.findFirst({
      where: { ...where, state: { in: ["OPEN", "SENT"] } },
      select: { id: true, state: true, offer: true },
    });
    if (active) return ok(active);
    // File desain ikut, supaya vendor bisa menghitung harga sablonnya.
    const designKey = await copyAsset(tx, product.designFileUrl);
    const items: Item[] = [
      {
        name: product.name,
        variant:
          product.variants.map((v) => v.options.join("/")).join(" · ") ||
          "Tanpa varian",
        qty: quantity,
        ...(designKey && { designKey }),
      },
    ];
    const quote = await tx.portalVendorQuote.create({
      data: {
        ...where,
        title: `${product.name} · ${po.title}`,
        dueDate,
        items,
      },
      select: { id: true, state: true, offer: true },
    });
    return ok(quote, 201);
  });
}
