import { setTimeout } from "node:timers/promises";
import { escapeIdentifier, Pool } from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required");

const schema = new URL(connectionString).searchParams.get("schema") ?? "public";
const table = `${escapeIdentifier(schema)}."PreOrder"`;
const pool = new Pool({
  connectionString,
  max: 1,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 15_000,
});
pool.on("error", (error) => console.error("PO closure database error", error));

async function closeExpiredPos() {
  const { rowCount } = await pool.query(`
    UPDATE ${table}
    SET "status" = 'CLOSED',
        "currentStep" = 3,
        "closedAt" = statement_timestamp() AT TIME ZONE 'UTC',
        "updatedAt" = statement_timestamp() AT TIME ZONE 'UTC'
    WHERE "status" = 'OPEN'
      AND "orderDeadline" <= statement_timestamp() AT TIME ZONE 'UTC'
  `);
  console.info(`PO closure completed: ${rowCount} closed`);
}

if (process.argv.includes("--once")) {
  try {
    await closeExpiredPos();
  } finally {
    await pool.end();
  }
} else {
  while (true) {
    const nextRun = Date.now() + 60_000;
    try {
      await closeExpiredPos();
    } catch (error) {
      console.error("PO closure failed", error);
    }
    await setTimeout(Math.max(0, nextRun - Date.now()));
  }
}
