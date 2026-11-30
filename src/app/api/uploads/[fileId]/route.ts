import { fail } from "@/lib/api-stub";
import { requireAuth } from "@/lib/auth-session";
import { readObject } from "@/lib/object-storage";
import { prisma } from "@/lib/prisma";
import { assetPath } from "@/lib/uploaded-assets";

const missing = () => fail("Berkas tidak ditemukan.", 404, "NOT_FOUND");

export async function GET(
  _req: Request,
  { params }: RouteContext<"/api/uploads/[fileId]">,
) {
  const { session, errorResponse } = await requireAuth();
  if (!session) return errorResponse;
  const { fileId } = await params;
  const asset = await prisma.uploadedAsset.findUnique({
    where: { id: fileId },
  });
  if (!asset) return missing();
  if (asset.ownerId !== session.user.id) {
    if (asset.kind !== "PRODUCT_IMAGE") return missing();
    const product = await prisma.product.findFirst({
      where: {
        imageUrl: assetPath(fileId),
        po: { publishedAt: { not: null }, status: { not: "DRAFT" } },
      },
      select: { id: true },
    });
    if (!product) return missing();
  }
  try {
    const bytes = await readObject(asset.objectKey);
    const name = asset.fileName.replace(/[^a-zA-Z0-9._ -]/g, "_");
    return new Response(bytes, {
      headers: {
        "Content-Type": asset.mimeType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `${asset.mimeType.startsWith("image/") ? "inline" : "attachment"}; filename="${name}"`,
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") return missing();
    console.error("Asset read failed", fileId, error);
    return fail(
      "Berkas belum bisa dibuka. Coba lagi.",
      503,
      "STORAGE_UNAVAILABLE",
    );
  }
}
