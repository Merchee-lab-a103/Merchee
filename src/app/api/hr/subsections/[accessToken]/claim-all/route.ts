import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ accessToken: string }> },
) {
  const { accessToken } = await params;
  return ok({ accessToken, allClaimed: true, updatedCount: 12 });
}
