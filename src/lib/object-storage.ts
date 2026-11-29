import { mkdir, open, readFile, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";

type S3Method = "GET" | "PUT" | "DELETE";
type S3Client = {
  file(key: string): {
    presign(options: { method: S3Method; expiresIn: number }): string;
  };
};

let client: S3Client | undefined;

function getS3Client() {
  if (client) return client;
  const {
    MERCHEE_S3_ENDPOINT,
    MERCHEE_S3_BUCKET,
    MERCHEE_S3_ACCESS_KEY,
    MERCHEE_S3_SECRET_KEY,
  } = process.env;
  const bun = (
    globalThis as typeof globalThis & {
      Bun?: {
        S3Client: new (options: {
          endpoint: string;
          bucket: string;
          accessKeyId: string;
          secretAccessKey: string;
          region: string;
          virtualHostedStyle: boolean;
        }) => S3Client;
      };
    }
  ).Bun;
  if (
    !bun ||
    !MERCHEE_S3_ENDPOINT ||
    !MERCHEE_S3_BUCKET ||
    !MERCHEE_S3_ACCESS_KEY ||
    !MERCHEE_S3_SECRET_KEY
  )
    throw new Error("RustFS requires Bun and the MERCHEE_S3_* configuration.");

  client = new bun.S3Client({
    endpoint: MERCHEE_S3_ENDPOINT,
    bucket: MERCHEE_S3_BUCKET,
    accessKeyId: MERCHEE_S3_ACCESS_KEY,
    secretAccessKey: MERCHEE_S3_SECRET_KEY,
    region: "us-east-1",
    virtualHostedStyle: false,
  });
  return client;
}

async function requestObject(key: string, method: S3Method, body?: Blob) {
  const url = getS3Client().file(key).presign({ method, expiresIn: 60 });
  const response = await fetch(url, {
    method,
    body,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {
    throw new Error(`RustFS ${method} request failed.`);
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw Object.assign(
      new Error(`RustFS ${method} returned HTTP ${response.status}.`),
      {
        code:
          response.status === 404 && method === "GET" ? "ENOENT" : undefined,
      },
    );
  }
  return response;
}

function localPath(key: string) {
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
  // Legacy payment proofs live directly under the configured directory.
  return join(directory, key.startsWith("proofs/") ? key.slice(7) : key);
}

function checkKey(key: string) {
  if (!/^(?:[a-z0-9_-]+\/)+[a-z0-9_-]+\.[a-z0-9]+$/i.test(key))
    throw new Error("Invalid object key.");
}

export async function writeObject(
  key: string,
  data: Uint8Array<ArrayBuffer>,
  contentType: string,
) {
  checkKey(key);
  if (process.env.MERCHEE_S3_ENDPOINT) {
    const response = await requestObject(
      key,
      "PUT",
      new Blob([data], { type: contentType }),
    );
    await response.body?.cancel();
    return;
  }

  const path = localPath(key);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const handle = await open(/* turbopackIgnore: true */ path, "wx", 0o600);
  try {
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    await unlink(path).catch(() => undefined);
    throw error;
  }
}

export async function readObject(key: string) {
  checkKey(key);
  if (process.env.MERCHEE_S3_ENDPOINT)
    return new Uint8Array(
      await (await requestObject(key, "GET")).arrayBuffer(),
    );
  return new Uint8Array(
    await readFile(/* turbopackIgnore: true */ localPath(key)),
  );
}

export async function deleteObject(key: string) {
  checkKey(key);
  if (process.env.MERCHEE_S3_ENDPOINT) {
    const response = await requestObject(key, "DELETE");
    await response.body?.cancel();
    return;
  }
  await unlink(localPath(key));
}
