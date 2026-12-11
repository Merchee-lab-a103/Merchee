import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { poNotEditable } from "@/lib/po-api";
import { lockPo, poCompleted } from "@/lib/po-lifecycle";
import { requireSameOrigin } from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";
import type { Item, Offer } from "@/modules/vendor/model";

/** Pilih vendor dari penawarannya: vendor, jenis, dan modal per pcs barang ikut terisi. */
export async function POST(
  req: NextRequest,
  {
    params,
  }: RouteContext<"/api/pos/[poId]/products/[productId]/quotes/[quoteId]/select">,
) {
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  const { poId, productId, quoteId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (!po) return errorResponse;

  return prisma.$transaction(async (tx) => {
    const locked = await lockPo(tx, poId);
    if (!locked) return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
    if (locked.status === "COMPLETED") return poCompleted();
    if (locked.status !== "DRAFT") return poNotEditable();
    const quote = await tx.portalVendorQuote.findFirst({
      where: { id: quoteId, poId, productId, state: "SENT" },
    });
    if (!quote)
      return fail(
        "Penawaran belum masuk atau sudah berubah. Muat ulang halaman.",
        409,
        "INVALID_STATUS",
      );
    const [profile, exists] = await Promise.all([
      tx.portalVendorProfile.findUnique({
        where: { userId: quote.ownerId },
        select: { name: true },
      }),
      tx.product.count({ where: { id: productId, poId } }),
    ]);
    if (!exists) return fail("Barang tidak ditemukan.", 404, "NOT_FOUND");
    if (!profile) return fail("Vendor tidak ditemukan.", 404, "NOT_FOUND");

    const offer = quote.offer as unknown as Offer;
    const quantity = (quote.items as unknown as Item[]).reduce(
      (sum, item) => sum + item.qty,
      0,
    );
    // Total penawaran = harga tingkat yang berlaku × jumlah, jadi hasil baginya bulat.
    const costPerPiece = Math.round(offer.total / quantity);
    const vendorSource = "Vendor Merchee";
    const vendor = await tx.vendor.upsert({
      where: { userId: quote.ownerId },
      create: {
        userId: quote.ownerId,
        name: profile.name,
        category: vendorSource,
      },
      update: { name: profile.name },
      select: { id: true, name: true },
    });
    const product = await tx.product.update({
      where: { id: productId, poId },
      data: {
        vendorId: vendor.id,
        vendorName: vendor.name,
        vendorSource,
        costPerPiece,
      },
      select: {
        vendorId: true,
        vendorName: true,
        vendorSource: true,
        costPerPiece: true,
        sampleStatus: true,
      },
    });
    return ok({ poId, productId, ...product });
  });
}
