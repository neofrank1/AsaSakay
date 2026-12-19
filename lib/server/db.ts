import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const globalDb = globalThis as typeof globalThis & {
  asaSakayPrisma?: PrismaClient;
};

export function getPrisma(): PrismaClient {
  if (globalDb.asaSakayPrisma) return globalDb.asaSakayPrisma;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const adapter = new PrismaPg({ connectionString, max: 5, connectionTimeoutMillis: 5000 });
  globalDb.asaSakayPrisma = new PrismaClient({ adapter });
  return globalDb.asaSakayPrisma;
}
