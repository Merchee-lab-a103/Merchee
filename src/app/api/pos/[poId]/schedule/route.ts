/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest } from "next/server";
import { ok, fail, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import { isDraft, poNotEditable, validNonEmptyString } from "@/lib/po-api";
import { checkWhatsapp } from "@/lib/po-rules";

export async function PATCH(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/schedule">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  const body = await parseBody<any>(req);
  if (
    body.picWhatsapp != null &&
    (typeof body.picWhatsapp !== "string" || checkWhatsapp(body.picWhatsapp))
  )
    return fail("Nomor WhatsApp PIC tidak valid.");
  if (
    !validNonEmptyString(body.orderDeadline) ||
    !validNonEmptyString(body.sizeChangeDeadline)
  )
    return fail("Deadline pemesanan dan perubahan ukuran wajib diisi.");
  const orderDeadline = new Date(body.orderDeadline);
  const sizeChangeDeadline = new Date(body.sizeChangeDeadline);
  if (
    Number.isNaN(orderDeadline.valueOf()) ||
    Number.isNaN(sizeChangeDeadline.valueOf())
  )
    return fail("Format deadline tidak valid.");
  if (sizeChangeDeadline > orderDeadline)
    return fail("Batas ganti ukuran tidak boleh setelah batas pesan.");
  let distributionDate: Date | null = null;
  if (body.distributionDate !== undefined && body.distributionDate !== null) {
    if (
      !validNonEmptyString(body.distributionDate) ||
      Number.isNaN(new Date(body.distributionDate).valueOf())
    )
      return fail("Tanggal distribusi tidak valid.");
    distributionDate = new Date(body.distributionDate);
  }
  if (
    body.distributionLocation !== undefined &&
    body.distributionLocation !== null &&
    !validNonEmptyString(body.distributionLocation)
  )
    return fail("Lokasi distribusi tidak valid.");
  const updated = await prisma.preOrder.update({
    where: { id: poId },
    data: {
      picWhatsapp:
        body.picWhatsapp === undefined
          ? undefined
          : body.picWhatsapp?.trim() || null,
      orderDeadline,
      sizeChangeDeadline,
      ...(body.distributionDate !== undefined ? { distributionDate } : {}),
      ...(body.distributionLocation !== undefined
        ? { distributionLocation: body.distributionLocation?.trim() ?? null }
        : {}),
    },
  });
  return ok({
    poId,
    orderDeadline: updated.orderDeadline,
    sizeChangeDeadline: updated.sizeChangeDeadline,
    distributionDate: updated.distributionDate,
    distributionLocation: updated.distributionLocation,
    picWhatsapp: updated.picWhatsapp,
  });
}
