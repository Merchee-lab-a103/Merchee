import type { NextRequest } from "next/server";

import { fail, ok } from "@/lib/api-stub";
import { requireAuth } from "@/lib/auth-session";
import { getBuyerCatalog } from "@/lib/buyer-orders";

export async function GET(
  _req: NextRequest,
  { params }: RouteContext<"/api/public/pos/[slug]">,
) {
  const { errorResponse } = await requireAuth();
  if (errorResponse) return errorResponse;

  const { slug } = await params;
  const catalog = await getBuyerCatalog(slug);
  if (!catalog) return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
  return ok(catalog);
}
