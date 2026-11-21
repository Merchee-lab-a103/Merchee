import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const body = await parseBody<{
    items: Array<{
      productId: string;
      variantKey?: string;
      promisedQty: number;
      receivedQty: number;
    }>;
    shortageNotes?: Array<{ subsectionId: string; note: string }>;
  }>(req);

  return ok({
    poId,
    allArrived: true,
    buyerOrdersStatusUpdatedTo: "READY_FOR_PICKUP",
    recordedItems: body.items ?? [],
    shortageNotes: body.shortageNotes ?? [],
  });
}
