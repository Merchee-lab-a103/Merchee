import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const body = await parseBody(req);
  return ok(
    {
      id: "ord_new_01",
      poSlug: slug,
      status: "UNPAID",
      ...body,
    },
    201,
  );
}
