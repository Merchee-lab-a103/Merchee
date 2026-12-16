import { NextRequest } from "next/server";
import { ok, fail, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import { scheduleEditable } from "@/lib/po-schedule";
import { unconfirmedPayments } from "@/lib/vendor-portal-link";
import {
  isDraft,
  poNotEditable,
  publishReadiness,
  validNonEmptyString,
} from "@/lib/po-api";

export async function GET(
  _req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]">,
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  const po = await prisma.preOrder.findUniqueOrThrow({
    where: { id: poId },
    include: {
      organization: true,
      paymentMethods: true,
      _count: {
        select: {
          products: true,
          packages: true,
          paymentMethods: true,
          subsections: true,
        },
      },
    },
  });
  return ok({
    ...po,
    schedule: {
      orderDeadline: po.orderDeadline,
      sizeChangeDeadline: po.sizeChangeDeadline,
      distributionDate: po.distributionDate,
      distributionLocation: po.distributionLocation,
      picWhatsapp: po.picWhatsapp,
      editable: await scheduleEditable(po),
    },
    catalogSummary: {
      productCount: po._count.products,
      packageCount: po._count.packages,
    },
    publishReadiness: publishReadiness(po),
    unconfirmedPayments: await unconfirmedPayments(poId),
  });
}

export async function PATCH(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  const body = await parseBody<{ title?: unknown; currentStep?: unknown }>(req);
  const data: { title?: string; currentStep?: number } = {};
  if (body.title !== undefined) {
    if (!validNonEmptyString(body.title)) return fail("Judul PO tidak valid.");
    data.title = body.title.trim();
  }
  if (body.currentStep !== undefined) {
    if (
      typeof body.currentStep !== "number" ||
      !Number.isInteger(body.currentStep) ||
      body.currentStep < 1 ||
      body.currentStep > 6
    )
      return fail("currentStep harus bernilai 1 sampai 6.");
    data.currentStep = body.currentStep;
  }
  if (!Object.keys(data).length)
    return fail("Tidak ada data yang dapat diperbarui.");
  return ok(await prisma.preOrder.update({ where: { id: poId }, data }));
}

export async function DELETE(
  _req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  await prisma.preOrder.delete({ where: { id: poId } });
  return ok({ deletedId: poId });
}
