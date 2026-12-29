import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { routeCatalog } from "../../db/inventory/catalog.mjs";

export async function importCatalog(db: Prisma.TransactionClient) {
  const data = routeCatalog().map(({ code, name, source }) => ({ code, name, source }));
  const { count } = await db.route.createMany({ data, skipDuplicates: true });
  return { created: count, skipped: data.length - count };
}
