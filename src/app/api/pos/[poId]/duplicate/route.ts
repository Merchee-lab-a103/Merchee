// file: src/app/api/pos/[poId]/duplicate/route.ts
import { NextRequest } from "next/server";
import { ok } from "@/lib/api-stub";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ poId: string }> },
) {
  const { poId } = await params;
  return ok(
    {
      sourcePoId: poId,
      newPoId: "po_copy_01",
      status: "DRAFT",
      currentStep: 1,
    },
    201,
  );
}
