import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { poNotEditable } from "@/lib/po-api";
import { lockPo, poCompleted } from "@/lib/po-lifecycle";
import { requireSameOrigin } from "@/lib/po-workflow";
import { prisma } from "@/lib/prisma";
import { dropRejected } from "@/lib/vendor-orders";
import { rejectedOrderIds } from "@/lib/vendor-portal-link";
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
    // Setelah PO ditutup, vendor hanya bisa diganti kalau vendor lama menolak.
    const rejected =
      locked.status === "CLOSED"
        ? await rejectedOrderIds(tx, poId, productId)
        : [];
    if (locked.status !== "DRAFT" && !rejected.length) return poNotEditable();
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
        select: {
          name: true,
          whatsapp: true,
          provider: true,
          accountNumber: true,
          accountName: true,
        },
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
    // Rekening dan WhatsApp dari profil vendor, dipakai Bayar vendor dan "Chat vendor".
    // Format rekening mengikuti `bankDetails` ("BCA 123 a.n. Nama").
    const contact = {
      name: profile.name,
      whatsapp: profile.whatsapp,
      bankAccount: `${profile.provider.toUpperCase()} ${profile.accountNumber} a.n. ${profile.accountName}`,
    };
    const vendor = await tx.vendor.upsert({
      where: { userId: quote.ownerId },
      create: { userId: quote.ownerId, category: vendorSource, ...contact },
      update: contact,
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
    // Pesanan yang ditolak dihapus; barangnya dikirim ulang dari Rekap.
    await dropRejected(tx, rejected);
    return ok({ poId, productId, ...product });
  });
}
