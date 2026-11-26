import type { NextRequest } from "next/server";

import { ok } from "@/lib/api-stub";
import { requireAuth } from "@/lib/auth-session";
import { getBuyerOrder } from "@/lib/buyer-orders";

export async function GET(
  _req: NextRequest,
  { params }: RouteContext<"/api/public/pos/[slug]/my-order">,
) {
  const { session, errorResponse } = await requireAuth();
  if (errorResponse || !session) return errorResponse;

  const { slug } = await params;
  const order = await getBuyerOrder(slug, session.user.id);
  return ok({ poSlug: slug, order });
}
