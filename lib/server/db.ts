import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

type Access = "public" | "admin";
const globalDb = globalThis as typeof globalThis & {
  asaSakayClients?: Partial<Record<Access, PrismaClient>>;
};

export function getPrisma(access: Access = "public"): PrismaClient {
  const clients = globalDb.asaSakayClients ??= {};
  const cached = clients[access];
  if (cached) return cached;

  const variable = access === "admin" ? "ADMIN_DATABASE_URL" : "DATABASE_URL";
  const connectionString = process.env[variable];
  if (!connectionString) throw new Error(`${variable} is required`);

  const adapter = new PrismaPg({ connectionString, max: 5, connectionTimeoutMillis: 5000 });
  clients[access] = new PrismaClient({ adapter });
  return clients[access];
}
