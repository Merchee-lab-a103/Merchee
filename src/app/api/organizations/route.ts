import { NextRequest } from "next/server";
import { ok, parseBody } from "@/lib/api-stub";

export async function GET() {
  return ok([
    {
      id: "org_01",
      name: "COMPFEST 18",
      description: "Kepanitiaan IT Fasilkom UI",
    },
  ]);
}

export async function POST(req: NextRequest) {
  const body = await parseBody<{ name: string; description?: string }>(req);
  return ok(
    { id: "org_new", name: body.name, description: body.description ?? null },
    201,
  );
}
