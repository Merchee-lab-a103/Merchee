import type { NextRequest } from "next/server";
import { fail, ok, parseBody } from "@/lib/api-stub";
import { requirePic } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import { validNonEmptyString } from "@/lib/po-api";
import { requireSameOrigin } from "@/lib/po-workflow";

export async function GET() {
  const { session, errorResponse } = await requirePic();
  if (!session) return errorResponse;
  return ok(
    await prisma.organization.findMany({
      where: { ownerId: session.user.id },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
  );
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requirePic();
  if (!session) return errorResponse;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  const body = await parseBody<{
    name?: unknown;
    description?: unknown;
  } | null>(req);
  if (
    !validNonEmptyString(body?.name) ||
    (body.description != null && typeof body.description !== "string")
  )
    return fail("Nama organisasi wajib diisi.");
  return ok(
    await prisma.organization.create({
      data: {
        ownerId: session.user.id,
        name: body.name.trim(),
        description:
          typeof body.description === "string"
            ? body.description.trim() || null
            : null,
      },
    }),
    201,
  );
}
