/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest } from "next/server";
import { ok, fail, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import {
  isDraft,
  paymentProviderCodes,
  poNotEditable,
  validNonEmptyString,
} from "@/lib/po-api";
export async function PATCH(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/payment-methods/[methodId]">,
) {
  const { poId, methodId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  const body = await parseBody<any>(req);
  const data: any = {};
  if (body.providerCode !== undefined) {
    if (!paymentProviderCodes.includes(body.providerCode))
      return fail("Penyedia pembayaran tidak valid.");
    data.providerCode = body.providerCode;
  }
  for (const f of ["accountNumber", "accountName"] as const)
    if (body[f] !== undefined) {
      if (!validNonEmptyString(body[f])) return fail(`${f} wajib diisi.`);
      data[f] = body[f].trim();
    }
  if (body.qrUrl !== undefined) {
    if (body.qrUrl !== null && !validNonEmptyString(body.qrUrl))
      return fail("qrUrl tidak valid.");
    data.qrUrl = body.qrUrl?.trim() ?? null;
  }
  if (!Object.keys(data).length)
    return fail("Tidak ada data yang dapat diperbarui.");
  const result = await prisma.paymentMethod.updateMany({
    where: { id: methodId, poId },
    data,
  });
  if (!result.count)
    return fail("Metode pembayaran tidak ditemukan.", 404, "NOT_FOUND");
  return ok(
    await prisma.paymentMethod.findUniqueOrThrow({ where: { id: methodId } }),
  );
}
export async function DELETE(
  _req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/payment-methods/[methodId]">,
) {
  const { poId, methodId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  const result = await prisma.paymentMethod.deleteMany({
    where: { id: methodId, poId },
  });
  if (!result.count)
    return fail("Metode pembayaran tidak ditemukan.", 404, "NOT_FOUND");
  return ok({ deletedId: methodId });
}
