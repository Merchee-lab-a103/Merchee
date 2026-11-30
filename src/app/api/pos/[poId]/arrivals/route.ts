import type { NextRequest } from "next/server";
import { parseBody } from "@/lib/api-stub";
import { requirePoOwner } from "@/lib/auth-session";
import { requireSameOrigin } from "@/lib/po-workflow";
import { recordArrivals } from "@/lib/production";

export async function POST(
  req: NextRequest,
  { params }: RouteContext<"/api/pos/[poId]/arrivals">,
) {
  const { poId } = await params;
  const { errorResponse } = await requirePoOwner(poId);
  if (errorResponse) return errorResponse;
  const forbidden = requireSameOrigin(req);
  return forbidden ?? recordArrivals(poId, await parseBody(req));
}
