"use server";

import { getCookies, getSessionCookie } from "better-auth/cookies";
import { cookies, headers } from "next/headers";

import { auth } from "@/lib/auth";
import { checkSession } from "@/lib/auth-session";

export async function recoverSession(): Promise<boolean> {
  const requestHeaders = await headers();
  if (!getSessionCookie(requestHeaders)) return true;

  try {
    if ((await checkSession(requestHeaders))?.user) return true;
  } catch {
    return false;
  }

  const store = await cookies();
  const { sessionToken, sessionData, dontRememberToken } = getCookies(
    auth.options,
  );
  const incoming = store.getAll();
  for (const { name, attributes } of [
    sessionToken,
    sessionData,
    dontRememberToken,
  ]) {
    const base = name.replace(/^__Secure-/, "");
    const legacy = base.replace(".", "-");
    const variants = [base, `__Secure-${base}`, legacy, `__Secure-${legacy}`];
    for (const cookie of incoming) {
      if (
        !variants.some(
          (variant) =>
            cookie.name === variant || cookie.name.startsWith(`${variant}.`),
        )
      )
        continue;
      store.set(cookie.name, "", {
        ...attributes,
        sameSite: attributes.sameSite.toLowerCase() as
          "lax" | "strict" | "none",
        secure: attributes.secure || cookie.name.startsWith("__Secure-"),
        maxAge: 0,
      });
    }
  }
  return true;
}
