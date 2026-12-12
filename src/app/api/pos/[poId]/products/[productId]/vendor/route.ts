import type { NextRequest } from "next/server";

import { fail, ok, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { isRecord } from "@/lib/buyer-variants";
import { poNotEditable, validNonEmptyString } from "@/lib/po-api";
import { lockPo, poCompleted } from "@/lib/po-lifecycle";
import { prisma } from "@/lib/prisma";

export async function PUT(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/products/[productId]/vendor">,
) {
  const { poId, productId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;

  const body = await parseBody<unknown>(req);
  if (
    !isRecord(body) ||
    !validNonEmptyString(body.vendorName) ||
    !validNonEmptyString(body.vendorSource) ||
    typeof body.costPerPiece !== "number" ||
    !Number.isInteger(body.costPerPiece) ||
    body.costPerPiece <= 0 ||
    body.costPerPiece > 2_147_483_647 ||
    (body.sampleStatus !== "ACCEPTED" && body.sampleStatus !== "WAITING")
  )
    return fail("Isi data vendor dan modal per pcs yang valid.");

  const data = {
    vendorName: body.vendorName.trim(),
    vendorSource: body.vendorSource.trim(),
    costPerPiece: body.costPerPiece,
    sampleStatus: body.sampleStatus,
  } as const;
  return prisma.$transaction(async (tx) => {
    const po = await lockPo(tx, poId);
    if (!po) return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
    if (po.status === "COMPLETED") return poCompleted();
    if (po.status !== "DRAFT" && po.status !== "CLOSED") return poNotEditable();
    const where = { id: productId, poId };
    const fields = {
      vendorName: true,
      vendorSource: true,
      costPerPiece: true,
      sampleStatus: true,
    } as const;
    const product = await tx.product.findUnique({
      where,
      select: { ...fields, vendor: { select: { userId: true } } },
    });
    if (!product) return fail("Barang tidak ditemukan.", 404, "NOT_FOUND");
    // Vendor Merchee hanya dari Cari vendor (punya akun portal); nama diganti
    // manual atau jenis lain = bukan lagi vendor dari Cari vendor.
    const renamed =
      product.vendorName?.trim().toLowerCase() !==
      data.vendorName.toLowerCase();
    const portal = Boolean(product.vendor?.userId);
    const merchee = data.vendorSource.toLowerCase() === "vendor merchee";
    if (po.status === "DRAFT" && merchee && (renamed || !portal))
      return fail("Pilih Vendor Merchee lewat Cari vendor.");
    const [saved] = await tx.product.updateManyAndReturn({
      where: {
        ...where,
        ...(po.status === "CLOSED" ? { costPerPiece: { lte: 0 } } : {}),
      },
      data:
        po.status === "DRAFT"
          ? {
              ...data,
              ...((renamed || (portal && !merchee)) && { vendorId: null }),
            }
          : {
              costPerPiece: data.costPerPiece,
              vendorName: product.vendorName?.trim()
                ? product.vendorName
                : data.vendorName,
              vendorSource: product.vendorSource?.trim()
                ? product.vendorSource
                : data.vendorSource,
            },
      select: fields,
    });
    if (!saved) return poNotEditable();
    return ok({ poId, productId, ...saved });
  });
}
