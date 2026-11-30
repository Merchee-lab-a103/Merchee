import type { NextRequest } from "next/server";
import { parseBody } from "@/lib/api-stub";
import { requireSameOrigin } from "@/lib/po-workflow";
import { recordReceipt } from "@/lib/distribution";

export async function POST(
  req: NextRequest,
  { params }: RouteContext<"/api/hr/subsections/[accessToken]/confirm-receipt">,
) {
  const { accessToken } = await params;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  return recordReceipt({ token: accessToken }, await parseBody(req));
}
