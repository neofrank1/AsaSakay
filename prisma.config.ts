import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env")) process.loadEnvFile();

const { DATABASE_URL, DB_APP_PASSWORD, DB_NAME, DB_HOST, DB_PORT } = process.env;
const url = DATABASE_URL ?? (DB_APP_PASSWORD && DB_NAME
  ? `postgresql://asasakay_app:${encodeURIComponent(DB_APP_PASSWORD)}@${DB_HOST ?? "127.0.0.1"}:${DB_PORT ?? "5432"}/${encodeURIComponent(DB_NAME)}`
  : undefined);

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: url ? { url } : undefined,
});
