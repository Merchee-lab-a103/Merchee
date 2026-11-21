import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; packageId: string }> },
) {
  const { poId, packageId } = await params;
  const body = await parseBody(req);
  return ok({ id: packageId, poId, ...body });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string; packageId: string }> },
) {
  const { packageId } = await params;
  return ok({ deletedId: packageId });
}
