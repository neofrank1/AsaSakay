import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";

// CLI commands use their own credentials, independent of the Next.js runtime.
export function databaseClient(runtime = false) {
  const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_APP_PASSWORD } = process.env;
  const password = runtime ? DB_APP_PASSWORD : DB_PASSWORD;
  if (!DB_NAME || !DB_USER || !password) throw new Error("Missing database settings. Check .env.");
  const adapter = new PrismaPg({
    host: DB_HOST || "127.0.0.1",
    port: Number(DB_PORT || 5432),
    database: DB_NAME,
    user: runtime ? "asasakay_app" : DB_USER,
    password,
    connectionTimeoutMillis: 5000,
  });
  return new PrismaClient({ adapter });
}

export async function transaction(work) {
  const prisma = databaseClient();
  try {
    await prisma.$transaction(work, { timeout: 60_000 });
  } finally {
    await prisma.$disconnect();
  }
}
