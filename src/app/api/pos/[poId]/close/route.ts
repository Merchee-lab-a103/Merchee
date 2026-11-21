import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok({ id: poId, status: "CLOSED", closedAt: new Date().toISOString() });
}
