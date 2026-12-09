import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";

import { demoAccounts, demoPoSlug, isDemoEnabled } from "@/lib/demo";
import { prisma } from "@/lib/prisma";

const path = "/sign-in/demo";

export const demoAuth = {
  id: "merchee-demo",
  rateLimit: [
    { pathMatcher: (requestPath) => requestPath === path, window: 60, max: 10 },
  ],
  endpoints: {
    signInDemo: createAuthEndpoint(path, { method: "POST" }, async (ctx) => {
      if (!isDemoEnabled()) throw new APIError("NOT_FOUND");
      const baseURL = process.env.BETTER_AUTH_URL;
      if (
        !baseURL ||
        ctx.request?.headers.get("origin") !== new URL(baseURL).origin
      ) {
        throw new APIError("FORBIDDEN");
      }

      const role: unknown = ctx.body?.role;
      if (role !== "PIC" && role !== "BUYER" && role !== "VENDOR")
        throw new APIError("BAD_REQUEST");

      const user = await prisma.user.findUnique({ where: demoAccounts[role] });
      if (!user?.roles.includes(role))
        throw new APIError("SERVICE_UNAVAILABLE");
      if (
        role === "VENDOR" &&
        !(await prisma.portalVendorProfile.findUnique({
          where: { userId: user.id },
          select: { userId: true },
        }))
      )
        throw new APIError("SERVICE_UNAVAILABLE");

      const session = await ctx.context.internalAdapter.createSession(user.id);
      if (!session) throw new APIError("SERVICE_UNAVAILABLE");
      await setSessionCookie(ctx, { session, user });

      ctx.setHeader("Cache-Control", "no-store");
      return ctx.json({
        redirectTo: {
          PIC: "/dashboard",
          BUYER: `/po/${demoPoSlug}`,
          VENDOR: "/vendor/pesanan",
        }[role],
      });
    }),
  },
} satisfies BetterAuthPlugin;
