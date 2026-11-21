import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok([
    {
      id: "sub_01",
      poId,
      name: "IT Development",
      hrName: "Hasya Azzahra",
      hrWhatsapp: "6281234567890",
      hrAccessToken: "hr_tok_itdev01",
    },
  ]);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const body = await parseBody(req);
  return ok(
    { id: "sub_new", poId, hrAccessToken: `hr_tok_${Date.now()}`, ...body },
    201,
  );
}
