import type { NextRequest } from "next/server";
import { parseBody } from "@/lib/api-stub";
import { requireSameOrigin } from "@/lib/po-workflow";
import { updateClaim } from "@/lib/distribution";

export async function PATCH(
  req: NextRequest,
  {
    params,
  }: RouteContext<"/api/hr/subsections/[accessToken]/members/[orderId]/claim">,
) {
  const { accessToken, orderId } = await params;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  return updateClaim({ token: accessToken }, orderId, await parseBody(req));
}
