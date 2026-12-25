import { readFile } from "node:fs/promises";
import { unconfirmedDestination, unconfirmedSide, validateDirection } from "../../lib/direction.ts";
import { databaseClient } from "../connection.mjs";
import inventory from "./jtransit.json" with { type: "json" };

const snapshot = new URL("osm-preview.geojson", import.meta.url);
const codes = new Set(inventory.routes.map(({ code }) => code));

// The audit writes each relation followed by its platforms in travel order.
export function osmDrafts(collection) {
  if (collection?.type !== "FeatureCollection" || collection.status !== "unverified" || !collection.features?.length) {
    throw new Error("Expected the unverified OSM preview");
  }
  const drafts = [], nodes = new Map();
  for (const { type, properties, geometry } of collection.features) {
    const { code, label, destination, source, osmNode, name, role } = properties;
    if (type !== "Feature" || !codes.has(code)) throw new Error("Invalid OSM route feature");
    if (geometry.type === "LineString") {
      const relation = /^OSM (\d+)\b/.exec(label)?.[1];
      if (!relation || !source?.startsWith(`https://www.openstreetmap.org/relation/${relation} ·`)) {
        throw new Error(`Check OSM source for ${code}`);
      }
      const id = `osm:relation:${relation}`;
      if (drafts.some((draft) => draft.id === id)) throw new Error(`Duplicate relation ${relation}`);
      drafts.push({
        code, id, label, source, destination: destination || unconfirmedDestination,
        vertices: geometry.coordinates, stops: [],
      });
      continue;
    }
    const draft = drafts.at(-1);
    if (geometry.type !== "Point" || draft?.code !== code || draft.label !== label ||
        !Number.isSafeInteger(osmNode) || osmNode <= 0 || !["platform", "platform_entry_only"].includes(role)) {
      throw new Error(`Check OSM platform for ${code}`);
    }
    const stop = {
      id: `osm:node:${osmNode}`, name, side: unconfirmedSide, point: geometry.coordinates,
      source: `https://www.openstreetmap.org/node/${osmNode} · © OpenStreetMap contributors, ODbL · Unverified`,
    };
    const previous = nodes.get(stop.id);
    if (previous && (previous.name !== name || previous.point[0] !== stop.point[0] || previous.point[1] !== stop.point[1])) {
      throw new Error(`Conflicting platform ${osmNode}`);
    }
    nodes.set(stop.id, stop);
    draft.stops.push(stop);
  }
  for (const draft of drafts) {
    const error = validateDirection({ ...draft, revision: "0" });
    if (error) throw new Error(`${draft.code}: ${error}`);
  }
  return drafts;
}

export async function importOsm(db) {
  const drafts = osmDrafts(JSON.parse(await readFile(snapshot, "utf8")));
  const codes = [...new Set(drafts.map(({ code }) => code))];
  return db.$transaction(async (tx) => {
    // Decide eligibility once per route so all variants are inserted together.
    const routes = await tx.route.findMany({
      where: { code: { in: codes }, active: false, verifiedOn: null, directions: { none: {} } },
      select: { code: true },
    });
    const created = routes.map(({ code }) => code);
    const paths = drafts.filter(({ code }) => created.includes(code));
    const points = new Map(paths.flatMap(({ stops }) => stops.map((stop) => [stop.id, stop])));
    // Never silently reuse an existing point that an administrator may have changed.
    for (const { id, name, side, point: [lng, lat], source } of points.values()) {
      await tx.$executeRaw`
        INSERT INTO boarding_points (id, name, boarding_side, location, source)
        VALUES (${id}, ${name}, ${side}, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, ${source})
      `;
    }
    const links = [];
    for (const { code, id, label, destination, source, vertices, stops } of paths) {
      const path = JSON.stringify({ type: "LineString", coordinates: vertices });
      await tx.$executeRaw`
        INSERT INTO route_directions (id, route_code, label, destination, path, source)
        VALUES (${id}, ${code}, ${label}, ${destination}, ST_GeomFromGeoJSON(${path}::text), ${source})
      `;
      stops.forEach((stop, index) => links.push({ directionId: id, pointId: stop.id, sequence: index + 1, source }));
    }
    if (links.length) await tx.routeBoardingPoint.createMany({ data: links });
    return {
      created, skipped: codes.filter((code) => !created.includes(code)),
      paths: paths.length, points: points.size, links: links.length,
    };
  }, { isolationLevel: "Serializable", timeout: 30000 });
}

if (import.meta.main) {
  if (process.argv.length !== 2) throw new Error("Use npm run db:osm with the saved preview");
  const db = databaseClient("admin");
  try {
    const result = await importOsm(db);
    console.log("Unpublished OpenStreetMap drafts", result);
  } finally {
    await db.$disconnect();
  }
}
