// file: src/lib/auth-session.ts
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { fail } from "@/lib/api-stub";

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

/**
 * Stub Guard PIC: memastikan user sudah login, tanpa query database
 */
export async function requirePoOwner(poId: string) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse || !session) {
    return { session: null, po: null, errorResponse };
  }

  // Opsional: gunakan ID "forbidden" untuk simulasi tampilan 403 di UI
  if (poId === "forbidden") {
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

  return {
    session,
    po: {
      id: poId,
      picId: session.user.id,
      title: "Merch Staff COMPFEST 18",
      status: "DRAFT",
    },
    errorResponse: null,
  };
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
