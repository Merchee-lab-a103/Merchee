import { NextRequest } from "next/server";
import { ok, fail } from "@/lib/api-stub";

export async function POST(req: NextRequest) {
  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file") as File | null;
  if (!file) return fail("File wajib diunggah.");

  return ok(
    {
      fileUrl: `https://storage.merchee.id/uploads/${Date.now()}-${file.name}`,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type,
    },
    201,
  );
}
