import type { NextRequest } from "next/server";
import { fail, ok, parseBody } from "@/lib/api-stub";
import { requirePic } from "@/lib/auth-session";
import { isRecord } from "@/lib/buyer-variants";
import { prisma } from "@/lib/prisma";
import { validNonEmptyString } from "@/lib/po-api";
import { requireSameOrigin } from "@/lib/po-workflow";

export async function PATCH(
  req: NextRequest,
  { params }: RouteContext<"/api/organizations/[orgId]">,
) {
  const { orgId } = await params;
  const { session, errorResponse } = await requirePic();
  if (!session) return errorResponse;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  const body = await parseBody<unknown>(req);
  if (
    !isRecord(body) ||
    (body.name === undefined && body.description === undefined) ||
    (body.name !== undefined && !validNonEmptyString(body.name)) ||
    (body.description != null && typeof body.description !== "string")
  )
    return fail("Data organisasi tidak valid.");
  const [org] = await prisma.organization.updateManyAndReturn({
    where: { id: orgId, ownerId: session.user.id },
    data: {
      name: typeof body.name === "string" ? body.name.trim() : undefined,
      description:
        typeof body.description === "string"
          ? body.description.trim() || null
          : (body.description as null | undefined),
    },
  });
  return org ? ok(org) : fail("Organisasi tidak ditemukan.", 404, "NOT_FOUND");
}
