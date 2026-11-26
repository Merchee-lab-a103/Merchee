import type { NextRequest } from "next/server";

import { fail, ok, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { isDraft, poNotEditable } from "@/lib/po-api";
import { subsectionFields } from "@/lib/po-rules";
import { prisma } from "@/lib/prisma";

export async function PATCH(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/subsections/[subsectionId]">,
) {
  const { poId, subsectionId: id } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();

  const where = { id, poId };
  const subsection = await prisma.subsection.findUnique({ where });
  if (!subsection) return fail("Bidang tidak ditemukan.", 404, "NOT_FOUND");

  const body = await parseBody<Record<string, unknown>>(req);
  if (
    !body ||
    !["name", "hrName", "hrWhatsapp"].some((key) => Object.hasOwn(body, key))
  ) {
    return fail("Tidak ada data bidang yang diperbarui.");
  }
  const fields = subsectionFields({ ...subsection, ...body });
  if (!fields)
    return fail("Isi nama bidang, nama HR, dan nomor WhatsApp yang valid.");
  return ok(await prisma.subsection.update({ where, data: fields }));
}

export async function DELETE(
  _req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/subsections/[subsectionId]">,
) {
  const { poId, subsectionId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();

  const deleted = await prisma.subsection.deleteMany({
    where: { id: subsectionId, poId, orders: { none: {} } },
  });
  if (!deleted.count)
    return fail("Bidang tidak ditemukan atau sudah dipakai.", 404, "NOT_FOUND");
  return ok({ deletedId: subsectionId });
}
