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
function paymentData(body: any) {
  return paymentProviderCodes.includes(body.providerCode) &&
    validNonEmptyString(body.accountNumber) &&
    validNonEmptyString(body.accountName) &&
    (body.qrUrl === undefined ||
      body.qrUrl === null ||
      validNonEmptyString(body.qrUrl))
    ? {
        providerCode: body.providerCode,
        accountNumber: body.accountNumber.trim(),
        accountName: body.accountName.trim(),
        qrUrl: body.qrUrl?.trim() ?? null,
      }
    : null;
}
export async function GET(
  _req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/payment-methods">,
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  return ok(
    await prisma.paymentMethod.findMany({
      where: { poId },
      orderBy: { createdAt: "asc" },
    }),
  );
}
export async function POST(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/payment-methods">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (!isDraft(po)) return poNotEditable();
  const data = paymentData(await parseBody(req));
  if (!data) return fail("Data metode pembayaran tidak valid.");
  return ok(
    await prisma.paymentMethod.create({ data: { poId, ...data } }),
    201,
  );
}
