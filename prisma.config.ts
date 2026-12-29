import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env")) process.loadEnvFile();

// The CLI uses the migration owner. DATABASE_URL belongs to the restricted app.
const { DB_USER, DB_PASSWORD, DB_NAME, DB_HOST, DB_PORT } = process.env;
const host = DB_HOST || "127.0.0.1";
const port = DB_PORT || "5432";
const tls = process.env.DB_SSL === "true" ? "?sslmode=require&sslaccept=strict" : "";
const url = DB_USER && DB_PASSWORD && DB_NAME
  ? `postgresql://${encodeURIComponent(DB_USER)}:${encodeURIComponent(DB_PASSWORD)}@${host}:${port}/${encodeURIComponent(DB_NAME)}${tls}`
  : undefined;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Preserve the retired runner's history on upgraded databases.
  experimental: { externalTables: true },
  tables: { external: ["public.schema_migrations"] },
  datasource: url ? { url, shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL } : undefined,
});
