import { fail, ok } from "@/lib/api-stub";
import { requirePic } from "@/lib/auth-session";
import { prisma } from "@/lib/prisma";
import { poCompleted } from "@/lib/po-lifecycle";
import { invalidStage, requireSameOrigin } from "@/lib/po-workflow";
import {
  inspectUpload,
  isAssetKind,
  saveAsset,
  uploadSizes,
} from "@/lib/uploaded-assets";

const maxRequest = 20 * 1024 * 1024 + 64 * 1024;

export async function POST(req: Request) {
  const { session, errorResponse } = await requirePic();
  if (!session) return errorResponse;
  const forbidden = requireSameOrigin(req);
  if (forbidden) return forbidden;
  const type = req.headers.get("content-type");
  if (!type?.startsWith("multipart/form-data;") || !req.body)
    return fail("Berkas wajib diunggah.");
  if (Number(req.headers.get("content-length")) > maxRequest)
    return fail("Berkas terlalu besar.", 413, "FILE_TOO_LARGE");
  let size = 0;
  const limited = req.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > maxRequest)
          controller.error(new Error("Upload limit exceeded"));
        else controller.enqueue(chunk);
      },
    }),
  );
  const form = await new Response(limited, {
    headers: { "Content-Type": type },
  })
    .formData()
    .catch(() => null);
  if (size > maxRequest)
    return fail("Berkas terlalu besar.", 413, "FILE_TOO_LARGE");
  const poId = form?.get("poId");
  const kind = form?.get("kind");
  const [file, ...extra] = form?.getAll("file") ?? [];
  if (
    typeof poId !== "string" ||
    !isAssetKind(kind) ||
    !(file instanceof File) ||
    extra.length
  )
    return fail("PO, jenis unggahan, dan satu berkas wajib diisi.");
  const po = await prisma.preOrder.findUnique({
    where: { id: poId, picId: session.user.id },
  });
  if (!po) return fail("PO tidak ditemukan.", 404, "NOT_FOUND");
  if (po.status === "COMPLETED") return poCompleted();
  if (po.status !== (kind === "VENDOR_PROOF" ? "CLOSED" : "DRAFT"))
    return invalidStage();
  if (file.size > uploadSizes[kind])
    return fail("Berkas terlalu besar.", 413, "FILE_TOO_LARGE");
  const content = await inspectUpload(file, kind);
  if (!content)
    return fail("Format berkas tidak didukung.", 400, "INVALID_FILE");
  try {
    return ok(await saveAsset(session.user.id, poId, kind, file, content), 201);
  } catch (error) {
    console.error("Asset upload failed", error);
    return fail(
      "Berkas belum tersimpan. Coba lagi.",
      503,
      "STORAGE_UNAVAILABLE",
    );
  }
}
