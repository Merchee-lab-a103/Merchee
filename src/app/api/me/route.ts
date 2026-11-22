import { fail, ok } from "@/lib/api-stub";
import { requireAuth } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse || !session) return errorResponse;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      roles: true,
      organizations: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  if (!user) {
    return fail(
      "Sesi tidak lagi valid. Silakan masuk kembali.",
      401,
      "UNAUTHORIZED",
    );
  }

  return ok(user);
}
