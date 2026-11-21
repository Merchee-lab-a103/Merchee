import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const publicSlug = `merch-${poId}`;
  return ok({
    id: poId,
    status: "OPEN",
    publicSlug,
    publicUrl: `https://merchee.id/po/${publicSlug}`,
  });
}
