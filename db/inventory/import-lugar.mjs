import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { databaseClient } from "../connection.mjs";
import { coordinate, unconfirmedDestination, lugarDirectionId, validateDirection } from "../../lib/direction.ts";
import { readFileSync } from "node:fs";

const snapshot = new URL("lugar-cebu.geojson", import.meta.url);
const codes = new Set(JSON.parse(readFileSync(snapshot, "utf8")).features.map(({ properties }) => properties.number));
const statuses = new Map([
  ["osm_route_relation", "OpenStreetMap"],
  ["archived_dotc_gtfs_shape", "DOTC archive (2017)"],
]);

// The source often describes a whole circuit. Preserve its order and repeated visits.
export function lugarDrafts(collection) {
  if (collection?.type !== "FeatureCollection" || !Array.isArray(collection.features)) {
    throw new Error("Expected a Lugar.ph FeatureCollection");
  }
  const drafts = new Map();
  for (const { type, properties, geometry } of collection.features) {
    const { number: code, name, status, source_url: url } = properties;
    if (!codes.has(code)) continue;
    if (drafts.has(code)) throw new Error(`Duplicate Lugar.ph code ${code}`);
    if (type !== "Feature" || geometry?.type !== "LineString" || !Array.isArray(geometry.coordinates) ||
        !statuses.has(status) || !name?.trim() || !url?.startsWith("https://")) {
      throw new Error(`Check Lugar.ph geometry and source for ${code}`);
    }
    const vertices = [];
    for (const point of geometry.coordinates) {
      if (!coordinate(point)) throw new Error(`Invalid coordinates for ${code}`);
      const last = vertices.at(-1);
      if (!last || last[0] !== point[0] || last[1] !== point[1]) vertices.push(point);
    }
    const label = `Lugar.ph · ${statuses.get(status)}`;
    const source = `${label} · ${name} · ${url} · © OpenStreetMap contributors, ODbL 1.0`;
    const draft = { code, label, source, destination: unconfirmedDestination, vertices, stops: [], id: lugarDirectionId(code) };
    const error = validateDirection({ ...draft, revision: "0" });
    if (error) throw new Error(`${code}: ${error}`);
    drafts.set(code, draft);
  }
  if (!drafts.size) throw new Error("No matching Lugar.ph codes");
  return [...drafts.values()];
}

async function prepare(file) {
  const bytes = await readFile(file);
  const collection = JSON.parse(bytes);
  const drafts = lugarDrafts(collection);
  // Omit unrelated routes and landmark anchors. Never turn landmarks into stops.
  const features = collection.features.filter(({ properties }) => codes.has(properties.number))
    .map(({ properties: { number, name, status, source_url }, geometry }) =>
      JSON.stringify({ type: "Feature", properties: { number, name, status, source_url }, geometry }));
  const metadata = {
    type: "FeatureCollection",
    source: "https://github.com/lugarph/lugar-ph-routes/blob/main/cebu_jeepney_network.geojson",
    sha256: createHash("sha256").update(bytes).digest("hex"),
    attribution: "Lugar.ph · © OpenStreetMap contributors · DOTC Cebu",
    license: "https://opendatacommons.org/licenses/odbl/1-0/",
  };
  const header = JSON.stringify(metadata, null, 2).slice(0, -2);
  await writeFile(snapshot, header + ',\n  "features": [\n    ' + features.join(",\n    ") + "\n  ]\n}\n");
  console.log(`Prepared ${drafts.length} matching paths. Database unchanged.`);
}

export async function importLugar(db) {
  const drafts = lugarDrafts(JSON.parse(await readFile(snapshot, "utf8")));
  return db.$transaction(async (tx) => {
    const created = [], skipped = [];
    for (const { code, id, label, source, destination, vertices } of drafts) {
      const path = JSON.stringify({ type: "LineString", coordinates: vertices });
      // Only seed existing empty drafts. Never replace a manually drawn or reviewed direction.
      const count = await tx.$executeRaw`
        INSERT INTO route_directions (id, route_code, label, destination, path, source)
        SELECT ${id}, r.code, ${label}, ${destination}, ST_GeomFromGeoJSON(${path}::text), ${source}
        FROM routes r
        WHERE r.code = ${code} AND NOT r.active AND r.verified_on IS NULL
          AND NOT EXISTS (SELECT FROM route_directions d WHERE d.route_code = r.code)
        ON CONFLICT DO NOTHING
      `;
      (count ? created : skipped).push(code);
    }
    return { created, skipped };
  }, { isolationLevel: "Serializable", timeout: 30000 });
}

if (import.meta.main) {
  if (process.argv.length === 4 && process.argv[2] === "--prepare") {
    await prepare(process.argv[3]);
  } else if (process.argv.length === 2) {
    const db = databaseClient("admin");
    try {
      const { created, skipped } = await importLugar(db);
      console.log(`Created ${created.length} unpublished Lugar.ph paths. Skipped ${skipped.length}.`);
      if (skipped.length) console.log("Missing or already maintained routes:", skipped.join(", "));
    } finally {
      await db.$disconnect();
    }
  } else throw new Error("Use npm run db:lugar or npm run db:lugar -- --prepare <file>");
}
