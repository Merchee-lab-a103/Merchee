import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function PATCH(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string; subsectionId: string }> },
) {
  const { poId, subsectionId } = await params;
  return ok({ poId, subsectionId, status: "COMPLETED" });
}
