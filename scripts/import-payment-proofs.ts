import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { escapeIdentifier, Pool } from "pg";

import { readObject, writeObject } from "@/lib/object-storage";
import { paymentProofMaxBytes } from "@/lib/payment-proof";
import {
  proofContentType,
  proofObjectKey,
} from "@/lib/payment-proof-reference";

const [source] = process.argv.slice(2);
const { DATABASE_URL, MERCHEE_S3_ENDPOINT } = process.env;
if (!source || !isAbsolute(source) || !DATABASE_URL || !MERCHEE_S3_ENDPOINT)
  throw new Error(
    "Pass the absolute legacy directory and configure DATABASE_URL and RustFS.",
  );

const schema = new URL(DATABASE_URL).searchParams.get("schema") ?? "public";
const pool = new Pool({ connectionString: DATABASE_URL, max: 1 });
const checksum = (data: Uint8Array) =>
  createHash("sha256").update(data).digest("hex");

try {
  const { rows } = await pool.query<{ id: string; key: string }>(
    `SELECT id, "proofImageUrl" AS key FROM ${escapeIdentifier(schema)}."Order"
     WHERE "proofImageUrl" IS NOT NULL ORDER BY id`,
  );
  let verified = 0;
  for (const { id, key } of rows) {
    const object = proofObjectKey(id, key);
    const bytes = await readFile(join(source, id, key));
    if (!bytes.length || bytes.length > paymentProofMaxBytes)
      throw new Error(`Unexpected proof size: ${object}`);

    let stored: Uint8Array;
    try {
      stored = await readObject(object);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      await writeObject(object, bytes, proofContentType(key));
      stored = await readObject(object);
    }
    const expected = checksum(bytes);
    if (checksum(stored) !== expected)
      throw new Error(`SHA-256 mismatch: ${object}`);
    console.info(`${expected}  ${object}`);
    verified++;
  }
  console.info(
    `Verified ${verified}/${rows.length} database-referenced proofs.`,
  );
} finally {
  await pool.end();
}
