import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; subsectionId: string }> },
) {
  const { poId, subsectionId } = await params;
  const body = await parseBody(req);
  return ok({ id: subsectionId, poId, ...body });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string; subsectionId: string }> },
) {
  const { subsectionId } = await params;
  return ok({ deletedId: subsectionId });
}
