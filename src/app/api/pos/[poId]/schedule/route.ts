/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest } from "next/server";
import { ok, fail, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import { isDraft, poNotEditable, validNonEmptyString } from "@/lib/po-api";
import { checkWhatsapp } from "@/lib/po-rules";
import { scheduleEditable } from "@/lib/po-schedule";
import { jakartaDay } from "@/modules/vendor/model";
import type { PoStatus } from "@prisma/client";

export async function PATCH(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/schedule">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  const body = await parseBody<any>(req);
  if (!isDraft(po)) return updateAfterPublish(po, body);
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

/**
 * Setelah PO dibuka hanya tanggal pembagian (sampai PO ditutup) dan lokasi
 * (sampai ada pesanan siap diambil) yang boleh diubah; batas waktu dan WhatsApp
 * PIC tidak.
 */
async function updateAfterPublish(
  po: {
    id: string;
    status: PoStatus;
    orderDeadline: Date | null;
    sizeChangeDeadline: Date | null;
    distributionDate: Date | null;
  },
  body: any,
) {
  const editable = await scheduleEditable(po);
  // Setelah PO dibuka, tanggal pembagian wajib ada (dipakai tenggat vendor).
  if (body.distributionDate === null)
    return fail("Tanggal pembagian wajib diisi.");
  if (
    body.orderDeadline !== undefined ||
    body.sizeChangeDeadline !== undefined ||
    body.picWhatsapp !== undefined ||
    (body.distributionDate !== undefined && !editable.distributionDate) ||
    (body.distributionLocation !== undefined && !editable.distributionLocation)
  )
    return poNotEditable();
  let distributionDate: Date | null = null;
  if (body.distributionDate !== undefined && body.distributionDate !== null) {
    if (
      !validNonEmptyString(body.distributionDate) ||
      Number.isNaN(new Date(body.distributionDate).valueOf())
    )
      return fail("Tanggal distribusi tidak valid.");
    distributionDate = new Date(body.distributionDate);
    // Pembeli sudah memesan dengan batas ini, jadi pembagian tidak boleh mendahuluinya.
    const latest = [po.orderDeadline, po.sizeChangeDeadline]
      .filter((d): d is Date => d !== null)
      .map((d) => jakartaDay(d))
      .sort()
      .at(-1);
    if (latest && jakartaDay(distributionDate) < latest)
      return fail(
        "Tanggal pembagian tidak boleh sebelum batas pesan & bayar dan batas ganti ukuran.",
      );
  }
  if (
    body.distributionLocation !== undefined &&
    body.distributionLocation !== null &&
    !validNonEmptyString(body.distributionLocation)
  )
    return fail("Lokasi distribusi tidak valid.");
  const updated = await prisma.preOrder.update({
    where: { id: po.id },
    data: {
      ...(body.distributionDate !== undefined ? { distributionDate } : {}),
      ...(body.distributionLocation !== undefined
        ? { distributionLocation: body.distributionLocation?.trim() ?? null }
        : {}),
    },
  });
  return ok({
    poId: po.id,
    orderDeadline: updated.orderDeadline,
    sizeChangeDeadline: updated.sizeChangeDeadline,
    distributionDate: updated.distributionDate,
    distributionLocation: updated.distributionLocation,
    picWhatsapp: updated.picWhatsapp,
  });
}
