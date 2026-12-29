import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";

// CLI commands use their own credentials, independent of the Next.js runtime.
export function databaseClient(access = "owner") {
  const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME, DB_APP_PASSWORD } = process.env;
  const [user, password] = {
    owner: [DB_USER, DB_PASSWORD],
    public: ["asasakay_app", DB_APP_PASSWORD],
    admin: ["asasakay_admin", process.env.DB_ADMIN_PASSWORD],
  }[access];
  if (!DB_NAME || !DB_USER || !password) throw new Error("Missing database settings. Check .env.");
  const adapter = new PrismaPg({
    host: DB_HOST || "127.0.0.1",
    port: Number(DB_PORT || 5432),
    database: DB_NAME,
    user,
    password,
    ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: true } : undefined,
    connectionTimeoutMillis: process.env.DB_SSL === "true" ? 15000 : 5000,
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
