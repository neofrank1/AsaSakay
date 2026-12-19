import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { databaseClient, transaction } from "./connection.mjs";

const migrations = new URL("./migrations/", import.meta.url);
const password = process.env.DB_APP_PASSWORD;
if (!password || password === process.env.DB_PASSWORD || !/^[a-zA-Z0-9._~-]+$/.test(password)) {
  throw new Error("Set a distinct, URL-safe DB_APP_PASSWORD.");
}

await transaction(async (client) => {
  await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('asasakay.migrations'))`;
  const [role] = await client.$queryRaw`
    SELECT shobj_description(oid, 'pg_authid') AS description, rolsuper
    FROM pg_roles WHERE rolname = 'asasakay_app'
  `;
  if (!role) {
    // CREATE ROLE cannot bind parameters directly. Scope the secret to this transaction.
    await client.$executeRaw`SELECT set_config('asasakay.app_password', ${password}, true)`;
    await client.$executeRaw`
      DO $$
      BEGIN
        EXECUTE format('CREATE ROLE asasakay_app LOGIN PASSWORD %L', current_setting('asasakay.app_password'));
        COMMENT ON ROLE asasakay_app IS 'AsaSakay runtime';
      END $$`;
  } else if (role.rolsuper || role.description !== "AsaSakay runtime") {
    throw new Error("Refusing to change an existing unmanaged asasakay_app role.");
  }

  await client.$executeRaw`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `;

  const files = (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort();
  const applied = await client.$queryRaw`SELECT filename, checksum FROM schema_migrations ORDER BY filename`;
  if (applied.some((row, index) => row.filename !== files[index])) {
    throw new Error("Migration history differs from disk. Restore missing or renamed migrations.");
  }
  for (const [index, filename] of files.entries()) {
    const sql = await readFile(new URL(filename, migrations), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    if (applied[index]) {
      if (applied[index].checksum !== checksum) throw new Error(`Applied migration changed: ${filename}`);
      continue;
    }
    // Only execute repository-owned migration files as complete SQL scripts.
    await client.$executeRawUnsafe(sql);
    await client.$executeRaw`
      INSERT INTO schema_migrations (filename, checksum) VALUES (${filename}, ${checksum})
    `;
    console.log(`Applied ${filename}`);
  }
  if (files.length === applied.length) console.log("No pending migrations.");
});

// Roles are shared across databases. Never rotate a live password from a test run.
const runtime = databaseClient(true);
try {
  await runtime.publishedBoarding.findFirst({ select: { code: true } });
} finally {
  await runtime.$disconnect();
}
