import { randomUUID } from "node:crypto";
import sharp from "sharp";

import { deleteObject, readObject, writeObject } from "@/lib/object-storage";
import { paymentProofMaxBytes } from "@/lib/payment-proof";
import {
  proofContentType,
  proofObjectKey,
} from "@/lib/payment-proof-reference";

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const jpegSignature = Buffer.from([255, 216, 255]);

export async function validateProofImage(file: File) {
  if (file.size === 0 || file.size > paymentProofMaxBytes) return null;
  const bytes = Buffer.from(await file.arrayBuffer());
  const extension = bytes.subarray(0, 8).equals(pngSignature)
    ? "png"
    : bytes.subarray(0, 3).equals(jpegSignature)
      ? "jpg"
      : null;
  if (!extension) return null;

  try {
    const image = sharp(bytes, {
      failOn: "warning",
      limitInputPixels: 32_000_000,
    });
    const metadata = await image.metadata();
    if (metadata.format !== (extension === "png" ? "png" : "jpeg")) return null;
    await image.stats();
    return { bytes, extension };
  } catch {
    return null;
  }
}

export async function saveProofImage(
  orderId: string,
  image: NonNullable<Awaited<ReturnType<typeof validateProofImage>>>,
) {
  const key = `${randomUUID()}.${image.extension}`;
  await writeObject(
    proofObjectKey(orderId, key),
    image.bytes,
    proofContentType(key),
  );
  return key;
}

export async function readProofImage(orderId: string, key: string) {
  const data = await readObject(proofObjectKey(orderId, key));
  return {
    data,
    contentType: proofContentType(key),
  };
}

export function removeProofImage(orderId: string, key: string) {
  return deleteObject(proofObjectKey(orderId, key));
}
