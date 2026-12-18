import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const project = "merchee-demo";
const repository = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const file = process.argv[2];
if (!file || process.argv.length !== 3)
  throw new Error("Usage: bun run reset:demo <active-demo-env-file>");

const previous = resolve(file);
const suffix =
  new Date().toISOString().slice(0, 10) + "-" + randomUUID().slice(0, 8);
const next = join(dirname(previous), `merchee-demo-${suffix}.env`);
const volume = `merchee-demo-postgres-${suffix}`;
const bucket = `merchee-demo-${suffix}`;
const image = `merchee-demo-reset-${suffix}`;
// Compose must resolve project settings from the selected file.
const env = { ...process.env };
for (const key of Object.keys(env)) {
  if (
    /^(MERCHEE_|POSTGRES_|RUSTFS_|GOOGLE_|BETTER_AUTH_|DATABASE_URL$|NEXT_PUBLIC_APP_URL$|COMPOSE_)/.test(
      key,
    )
  )
    delete env[key];
}

function docker(args: string[], step: string, capture = false) {
  const result = spawnSync("docker", args, {
    env,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  if (result.status !== 0) {
    const stderr = result.stderr?.trim();
    throw new Error(
      `Demo reset failed at ${step}.${stderr ? `\n${stderr}` : ""}`,
      { cause: result.error },
    );
  }
  return result.stdout ?? "";
}

function compose(
  envFile: string,
  args: string[],
  step: string,
  capture = false,
) {
  return docker(
    [
      "compose",
      "-p",
      project,
      "-f",
      resolve(repository, "compose.production.yml"),
      "--env-file",
      envFile,
      "--profile",
      "po-close",
      "--profile",
      "demo",
      ...args,
    ],
    step,
    capture,
  );
}

function demoConfig(envFile: string) {
  const config = JSON.parse(
    compose(
      envFile,
      ["config", "--format", "json"],
      "validate Compose config",
      true,
    ),
  );
  const app = config.services?.app?.environment;
  const db = config.services?.db?.environment;
  const databaseUrl = app?.DATABASE_URL;
  const url =
    typeof databaseUrl === "string" && URL.canParse(databaseUrl)
      ? new URL(databaseUrl)
      : null;
  if (
    config.name !== project ||
    app?.MERCHEE_DEMO_ENABLED !== "true" ||
    db?.POSTGRES_DB !== "merchee_demo" ||
    url?.hostname !== "db" ||
    url.pathname !== "/merchee_demo" ||
    !config.volumes?.["postgres-data"]?.external ||
    !app?.MERCHEE_S3_BUCKET ||
    typeof app.NEXT_PUBLIC_APP_URL !== "string" ||
    !app.NEXT_PUBLIC_APP_URL
  )
    throw new Error(
      "Use an active merchee-demo Compose env file for the dedicated merchee_demo database.",
    );
  return {
    volume: config.volumes["postgres-data"].name,
    bucket: app.MERCHEE_S3_BUCKET,
    origin: app.NEXT_PUBLIC_APP_URL,
    appImage: config.services?.app?.image,
    seedImage: config.services?.["seed-demo"]?.image,
    migrationImage: config.services?.migrate?.image,
  };
}

const previousContents = await readFile(previous, "utf8");
const { origin } = demoConfig(previous);
// Build from this checkout before stopping the live demo. Dedicated tags keep
// the images referenced by the previous environment available for rollback.
docker(
  [
    "build",
    "--target",
    "runner",
    "--build-arg",
    `NEXT_PUBLIC_APP_URL=${origin}`,
    "-t",
    `${image}:production`,
    repository,
  ],
  "build demo app and seed",
);
docker(
  [
    "build",
    "--target",
    "migrator",
    "-t",
    `${image}:migrate-production`,
    repository,
  ],
  "build demo migrator",
);

const contents = previousContents.replace(
  /^\s*(?:export\s+)?(?:POSTGRES_VOLUME|MERCHEE_S3_BUCKET|MERCHEE_IMAGE)\s*=.*$/gm,
  "",
);
await writeFile(
  next,
  `${contents.trimEnd()}\nPOSTGRES_VOLUME=${volume}\nMERCHEE_S3_BUCKET=${bucket}\nMERCHEE_IMAGE=${image}\n`,
  {
    mode: 0o600,
    flag: "wx",
  },
);
const target = demoConfig(next);
if (
  target.volume !== volume ||
  target.bucket !== bucket ||
  target.appImage !== `${image}:production` ||
  target.seedImage !== target.appImage ||
  target.migrationImage !== `${image}:migrate-production`
)
  throw new Error(
    "The reset env file did not resolve to the new volume, bucket, and image.",
  );

console.info(`Demo environment: ${previous}\nNew demo environment: ${next}`);
const restoreWorker = compose(
  previous,
  ["ps", "--status", "running", "--services"],
  "check running services",
  true,
)
  .split(/\r?\n/)
  .includes("po-close-worker");
docker(["volume", "create", volume], "create PostgreSQL volume");
compose(previous, ["stop", "app", "po-close-worker"], "stop demo app");
compose(
  next,
  ["up", "-d", "--wait", "db", "rustfs"],
  "start database and storage",
);
compose(next, ["run", "--rm", "--no-deps", "migrate"], "apply migrations");
compose(
  next,
  ["run", "--rm", "--no-deps", "storage-init"],
  "initialize demo bucket",
);
compose(next, ["run", "--rm", "--no-deps", "seed-demo"], "seed all demo roles");
compose(
  next,
  [
    "up",
    "-d",
    "--no-deps",
    "app",
    ...(restoreWorker ? ["po-close-worker"] : []),
  ],
  "start demo app",
);
