import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

type Access = "public" | "admin" | "demo";
const globalDb = globalThis as typeof globalThis & {
  asaSakayClients?: Partial<Record<Access, PrismaClient>>;
};

export function getPrisma(access: Access = "public"): PrismaClient {
  if (access === "demo" && (process.env.NODE_ENV !== "development" || process.env.LOCAL_ROUTE_DEMO !== "true")) {
    throw new Error("The demo database is disabled.");
  }
  const clients = globalDb.asaSakayClients ??= {};
  const cached = clients[access];
  if (cached) return cached;

  const variable = access === "admin" ? "ADMIN_DATABASE_URL" : "DATABASE_URL";
  const connectionString = process.env[variable];
  if (!connectionString) throw new Error(`${variable} is required`);

  const url = new URL(connectionString);
  if (access === "demo") url.pathname = "/asasakay_demo";
  else if (url.pathname === "/asasakay_demo") throw new Error("Reserve asasakay_demo for local test searches.");
  const adapter = new PrismaPg({ connectionString: url.href, max: 5, connectionTimeoutMillis: 5000 });
  clients[access] = new PrismaClient({ adapter });
  return clients[access];
}
