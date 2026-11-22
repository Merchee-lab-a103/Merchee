// file: src/lib/auth-session.ts
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { fail } from "@/lib/api-stub";
import { prisma } from "@/lib/prisma";

export async function getServerSession() {
  return auth.api.getSession({
    headers: await headers(),
  });
}

/**
 * Wajib login (validasi sesi BetterAuth)
 */
export async function requireAuth() {
  const session = await getServerSession();
  if (!session?.user) {
    return {
      session: null,
      errorResponse: fail(
        "Silakan masuk terlebih dahulu.",
        401,
        "UNAUTHORIZED",
      ),
    };
  }
  return { session, errorResponse: null };
}

/** Memastikan sesi aktif milik pengguna dengan peran PIC. */
export async function requirePic() {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse || !session) return { session: null, errorResponse };

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { roles: true },
  });
  if (!user?.roles.includes("PIC")) {
    return {
      session: null,
      errorResponse: fail("Akses ini khusus untuk PIC.", 403, "FORBIDDEN"),
    };
  }
  return { session, errorResponse: null };
}

/** Memastikan PO ada dan dimiliki oleh PIC aktif. */
export async function requirePoOwner(poId: string) {
  const { session, errorResponse } = await requirePic();
  if (errorResponse || !session) {
    return { session: null, po: null, errorResponse };
  }

  const po = await prisma.preOrder.findUnique({ where: { id: poId } });
  if (!po) {
    return {
      session,
      po: null,
      errorResponse: fail("PO tidak ditemukan.", 404, "NOT_FOUND"),
    };
  }
  if (po.picId !== session.user.id) {
    return {
      session,
      po: null,
      errorResponse: fail(
        "Kamu tidak punya akses ke PO ini.",
        403,
        "FORBIDDEN",
      ),
    };
  }
  return { session, po, errorResponse: null };
}

/**
 * Stub Guard Pembeli: memastikan user sudah login, tanpa query database
 */
export async function requireOrderOwner(orderId: string) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse || !session) {
    return { session: null, order: null, errorResponse };
  }

  if (orderId === "forbidden") {
    return {
      session,
      order: null,
      errorResponse: fail(
        "Kamu tidak punya akses ke pesanan ini.",
        403,
        "FORBIDDEN",
      ),
    };
  }

  return {
    session,
    order: {
      id: orderId,
      buyerId: session.user.id,
      status: "UNPAID",
    },
    errorResponse: null,
  };
}
