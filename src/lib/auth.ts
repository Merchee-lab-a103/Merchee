import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { isDemoEnabled } from "@/lib/demo";
import { demoAuth } from "@/lib/demo-auth";
import { prisma } from "@/lib/prisma";

const demoEnabled = isDemoEnabled();

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  rateLimit: demoEnabled ? { enabled: true } : undefined,
  socialProviders: demoEnabled
    ? {}
    : {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID as string,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
        },
      },
  user: {
    additionalFields: {
      roles: {
        type: "string[]",
        required: false,
        defaultValue: [],
        input: false, // Mencegah client menginjeksi role saat sign-up
      },
    },
  },
  plugins: demoEnabled ? [demoAuth, nextCookies()] : [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
