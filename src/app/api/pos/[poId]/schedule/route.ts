import { NextRequest } from "next/server";
import { ok, fail, parseBody } from "@/lib/api-stub";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const body = await parseBody<{
    orderDeadline: string;
    sizeChangeDeadline: string;
    distributionDate?: string;
    distributionLocation?: string;
  }>(req);

  if (
    body.sizeChangeDeadline &&
    body.orderDeadline &&
    new Date(body.sizeChangeDeadline) > new Date(body.orderDeadline)
  ) {
    return fail("Batas ganti ukuran tidak boleh setelah batas pesan.");
  }

  return ok({ poId, ...body });
}
