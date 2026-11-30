import { ok } from "@/lib/api-stub";
import { requirePic } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const { errorResponse } = await requirePic();
  if (errorResponse) return errorResponse;
  return ok(
    await prisma.vendor.findMany({
      select: { id: true, name: true, category: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
  );
}
