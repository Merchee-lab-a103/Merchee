import { NextRequest } from "next/server";
import { fail, ok, parseBody } from "@/lib/api-stub";
import { requireAuth } from "@/lib/auth-session";
import { demoAccounts, isDemoEnabled } from "@/lib/demo";
import { prisma } from "@/lib/prisma";

const SELF_ASSIGNABLE_ROLES = ["PIC", "BUYER"] as const;
type SelfAssignableRole = (typeof SELF_ASSIGNABLE_ROLES)[number];

function isSelfAssignableRole(role: unknown): role is SelfAssignableRole {
  return (
    typeof role === "string" &&
    SELF_ASSIGNABLE_ROLES.includes(role as SelfAssignableRole)
  );
}

export async function POST(req: NextRequest) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse || !session) return errorResponse;

  const body = await parseBody<{ role?: unknown }>(req);
  if (!isSelfAssignableRole(body.role)) {
    return fail("Peran hanya dapat berupa PIC atau BUYER.");
  }

  const role = body.role;
  if (isDemoEnabled() && session.user.id === demoAccounts.VENDOR.id) {
    return fail(
      "Akun vendor demo hanya dapat memilih peran Vendor.",
      403,
      "FORBIDDEN",
    );
  }
  if (
    isDemoEnabled() &&
    session.user.id === demoAccounts.BUYER.id &&
    role === "PIC"
  ) {
    return fail(
      "Akun pembeli demo hanya dapat memilih peran Pembeli.",
      403,
      "FORBIDDEN",
    );
  }
  const updateResult = await prisma.user.updateMany({
    where: {
      id: session.user.id,
      NOT: {
        roles: {
          has: role,
        },
      },
    },
    data: {
      roles: {
        push: role,
      },
    },
  });

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { roles: true },
  });

  if (!user) {
    return fail(
      "Sesi tidak lagi valid. Silakan masuk kembali.",
      401,
      "UNAUTHORIZED",
    );
  }

  const added = updateResult.count === 1;
  return ok({ role, added, roles: user.roles }, added ? 201 : 200);
}
