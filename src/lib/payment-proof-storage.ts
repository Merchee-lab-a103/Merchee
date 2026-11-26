import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import sharp from "sharp";

import { paymentProofMaxBytes } from "@/lib/payment-proof";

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

function proofPath(orderId: string, key: string) {
  const directory =
    process.env.MERCHEE_PAYMENT_PROOF_DIR ||
    (process.env.NODE_ENV === "production"
      ? ""
      : process.env.LOCALAPPDATA
        ? join(process.env.LOCALAPPDATA, "Merchee", "payment-proofs")
        : join(homedir(), ".merchee", "payment-proofs"));
  if (!isAbsolute(directory))
    throw new Error(
      "MERCHEE_PAYMENT_PROOF_DIR must point to an absolute private storage directory.",
    );
  if (!/^[a-z0-9_-]+$/i.test(orderId) || !isProofKey(key))
    throw new Error("Invalid payment proof reference.");
  return {
    folder: join(directory, orderId),
    path: join(directory, orderId, key),
  };
}

export function isProofKey(key: string | null): key is string {
  return (
    key !== null &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png)$/.test(key)
  );
}

export async function saveProofImage(
  orderId: string,
  image: NonNullable<Awaited<ReturnType<typeof validateProofImage>>>,
) {
  const key = `${randomUUID()}.${image.extension}`;
  const { folder, path } = proofPath(orderId, key);
  await mkdir(folder, { recursive: true, mode: 0o700 });
  // Payment proofs are provided by the runtime mount, outside the build output.
  const handle = await open(/* turbopackIgnore: true */ path, "wx", 0o600);
  try {
    try {
      await handle.writeFile(image.bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    await unlink(path).catch(() => undefined);
    throw error;
  }
  return key;
}

export async function readProofImage(orderId: string, key: string) {
  const data = await readFile(
    /* turbopackIgnore: true */ proofPath(orderId, key).path,
  );
  return {
    data,
    contentType: key.endsWith(".png") ? "image/png" : "image/jpeg",
  };
}

export function removeProofImage(orderId: string, key: string) {
  return unlink(proofPath(orderId, key).path);
}
