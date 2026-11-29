import { Prisma, type PoStatus } from "@prisma/client";

import { fail } from "@/lib/api-stub";

export async function lockPo(
  tx: Prisma.TransactionClient,
  poId: string,
  exclusive = false,
) {
  const lock = exclusive ? Prisma.sql`FOR UPDATE` : Prisma.sql`FOR SHARE`;
  const [po] = await tx.$queryRaw<
    { status: PoStatus; publishedAt: Date | null; completedAt: Date | null }[]
  >`
    SELECT "status"::text AS "status", "publishedAt", "completedAt"
    FROM "PreOrder" WHERE id = ${poId} ${lock}
  `;
  return po;
}

export const poCompleted = () =>
  fail("PO sudah selesai dan hanya dapat dilihat.", 409, "PO_COMPLETED");
