import type { NextRequest } from "next/server";

import { fail, ok, parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { poNotEditable } from "@/lib/po-api";
import { subsectionFields } from "@/lib/po-rules";
import { prisma } from "@/lib/prisma";

export async function GET(
  _req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/subsections">,
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;

  return ok(
    await prisma.subsection.findMany({
      where: { poId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  );
}

export async function POST(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/subsections">,
) {
  const { poId } = await params;
  const { po, errorResponse } = await requirePoOwner(poId);
  if (errorResponse || !po) return errorResponse!;
  if (po.status !== "DRAFT" && po.status !== "OPEN") return poNotEditable();

  const fields = subsectionFields(await parseBody(req));
  if (!fields)
    return fail("Isi nama bidang, nama HR, dan nomor WhatsApp yang valid.");

  return ok(await prisma.subsection.create({ data: { poId, ...fields } }), 201);
}
