import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ orderId: string }> },
) {
  const { orderId } = await params;
  const body = await parseBody<{
    items: Array<{
      orderItemId: string;
      selectedOptions: Record<string, string>;
    }>;
  }>(req);
  return ok({
    orderId,
    optionsUpdatedAt: new Date().toISOString(),
    items: body.items ?? [],
  });
}
