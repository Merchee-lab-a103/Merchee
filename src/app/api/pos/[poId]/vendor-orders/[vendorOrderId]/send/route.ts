import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string; vendorOrderId: string }> },
) {
  const { poId, vendorOrderId } = await params;
  const body = await parseBody<{
    bankAccount: string;
    dpProofUrl: string;
    paymentScheme: "DP_50" | "FULL" | "ONLINE_STORE";
  }>(req);

  return ok({
    poId,
    vendorOrderId,
    sendStatus: "SENT",
    sentAt: new Date().toISOString(),
    allVendorsSent: true,
    ...body,
  });
}
