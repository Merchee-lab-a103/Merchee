import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok([
    {
      id: "pm_01",
      poId,
      providerCode: "BCA",
      accountNumber: "5271984321",
      accountName: "Joachim Susatiyo",
      qrUrl: null,
    },
  ]);
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  const body = await parseBody(req);
  return ok({ id: "pm_new", poId, ...body }, 201);
}
