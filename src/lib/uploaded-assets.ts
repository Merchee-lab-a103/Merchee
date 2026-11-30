import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { deleteObject, writeObject } from "@/lib/object-storage";
import { validateProofImage } from "@/lib/payment-proof-storage";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

const mib = 1024 * 1024;
export const uploadSizes = {
  PRODUCT_IMAGE: 5 * mib,
  DESIGN: 20 * mib,
  VENDOR_PROOF: 5 * mib,
};
export type AssetKind = keyof typeof uploadSizes;
export const isAssetKind = (kind: unknown): kind is AssetKind =>
  typeof kind === "string" && Object.hasOwn(uploadSizes, kind);
export const assetPath = (id: string) => `/api/uploads/${id}`;
const assetId = (url: unknown) =>
  typeof url === "string"
    ? /^\/api\/uploads\/([a-f0-9-]{36})$/.exec(url)?.[1]
    : undefined;

export async function verifyAsset(
  tx: Prisma.TransactionClient,
  url: unknown,
  ownerId: string,
  poId: string,
  kind: AssetKind,
) {
  const id = assetId(url);
  if (!id) return false;
  return Boolean(
    await tx.uploadedAsset.findFirst({
      where: {
        id,
        ownerId,
        kind,
        ...(kind === "VENDOR_PROOF" ? { poId } : {}),
      },
      select: { id: true },
    }),
  );
}

export async function inspectUpload(file: File, kind: AssetKind) {
  if (file.size === 0 || file.size > uploadSizes[kind]) return null;
  const bytes = Buffer.from(await file.arrayBuffer());
  const isPdf = bytes.subarray(0, 5).toString() === "%PDF-";
  if (
    kind === "DESIGN" &&
    /\.ai$/i.test(file.name) &&
    (isPdf || bytes.subarray(0, 4).toString() === "%!PS")
  )
    return { bytes, ext: "ai", mimeType: "application/octet-stream" };
  if (kind !== "PRODUCT_IMAGE" && isPdf)
    return { bytes, ext: "pdf", mimeType: "application/pdf" };
  if (kind === "VENDOR_PROOF") {
    const image = await validateProofImage(file);
    return image
      ? {
          bytes,
          ext: image.extension,
          mimeType: image.extension === "png" ? "image/png" : "image/jpeg",
        }
      : null;
  }
  const source = sharp(bytes, {
    limitInputPixels: 32_000_000,
    failOn: "warning",
  });
  try {
    const { format } = await source.metadata();
    if (
      !format ||
      (kind === "DESIGN"
        ? format !== "png"
        : !["jpeg", "png", "webp", "gif"].includes(format))
    )
      return null;
    await source.stats();
    return {
      bytes,
      ext: format === "jpeg" ? "jpg" : format,
      mimeType: `image/${format}`,
    };
  } catch {
    return null;
  }
}

export async function saveAsset(
  ownerId: string,
  poId: string,
  kind: AssetKind,
  file: File,
  content: NonNullable<Awaited<ReturnType<typeof inspectUpload>>>,
) {
  const id = randomUUID();
  const objectKey = `uploads/${id}.${content.ext}`;
  await writeObject(objectKey, content.bytes, content.mimeType);
  try {
    const asset = await prisma.uploadedAsset.create({
      data: {
        id,
        ownerId,
        poId: kind === "VENDOR_PROOF" ? poId : null,
        kind,
        objectKey,
        fileName:
          file.name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 255) ||
          `berkas.${content.ext}`,
        fileSize: file.size,
        mimeType: content.mimeType,
      },
    });
    return {
      fileUrl: assetPath(id),
      fileName: asset.fileName,
      fileSize: asset.fileSize,
      mimeType: asset.mimeType,
    };
  } catch (error) {
    const recorded = await prisma.uploadedAsset
      .findUnique({ where: { id } })
      .catch(() => undefined);
    if (recorded === null) await deleteObject(objectKey).catch(() => undefined);
    throw error;
  }
}
