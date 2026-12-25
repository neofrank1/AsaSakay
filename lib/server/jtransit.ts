import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import inventory from "../../db/inventory/jtransit.json" with { type: "json" };

const listings = new Map(inventory.routes.map((route) => [route.code, route]));

export const catalog = {
  retrievedOn: inventory.retrievedOn,
  codes: [...listings.keys()].sort(),
  plannerPins: inventory.routes.filter((route) => route.plannerPin).length,
  withoutStops: inventory.routes.filter((route) => !route.directions.length).map((route) => route.code),
};

export function jTransitListing(code: string) {
  const route = listings.get(code);
  if (!route) return null;
  return { ...route, retrievedOn: inventory.retrievedOn, attribution: inventory.attribution, license: inventory.license };
}

export async function importJTransit(db: Prisma.TransactionClient) {
  if (inventory.kind !== "unverified" || !listings.size || listings.size !== inventory.routes.length) {
    throw new Error("Invalid JTransit inventory.");
  }
  const data = inventory.routes.map(({ code, source, directions }) => {
    // The outbound endpoints give reviewers a searchable working name only.
    const stops = directions.find(({ label }) => label === "Outbound")?.stops;
    const name = stops && stops.length > 1 ? `${stops[0]} → ${stops.at(-1)}` : `Jeepney route ${code}`;
    return { code, name, source: `${source} · ${inventory.retrievedOn} · Unverified JTransit listing`, active: false };
  });
  // Leave verification unset and let the primary key protect existing work even on concurrent imports.
  const { count } = await db.route.createMany({ data, skipDuplicates: true });
  return { created: count, skipped: data.length - count };
}
