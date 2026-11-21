import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; productId: string }> },
) {
  const { poId, productId } = await params;
  const body = await parseBody(req);
  return ok({ id: productId, poId, ...body });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; productId: string }> },
) {
  const { productId } = await params;
  const force = req.nextUrl.searchParams.get("force") === "true";
  return ok({ deletedId: productId, forced: force });
}
