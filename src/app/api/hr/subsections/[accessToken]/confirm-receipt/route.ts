// file: src/app/api/hr/subsections/[accessToken]/confirm-receipt/route.ts
import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ accessToken: string }> },
) {
  const { accessToken } = await params;
  const body = await parseBody<{
    status: "RECEIVED" | "SHORTAGE";
    shortages?: Array<{
      productName: string;
      missingQty: number;
      note?: string;
    }>;
  }>(req);

  return ok({
    accessToken,
    receiptStatus: body.status ?? "RECEIVED",
    shortages: body.shortages ?? [],
  });
}
