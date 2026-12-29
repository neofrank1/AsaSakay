import { readFileSync } from "node:fs";
import { join } from "node:path";

function readFeatures(file) {
  return JSON.parse(readFileSync(join(process.cwd(), "db/inventory", file), "utf8")).features;
}

// Directory and draft metadata come only from the two saved path collections.
// Never expose private inventory edits, point coordinates or unconnected streets.
export function routeCatalog() {
  /** @type {Map<string, {code: string, name: string, source: string, directions: {label: string, stops: string[]}[]}>} */
  const routes = new Map();
  for (const { properties: p } of readFeatures("lugar-cebu.geojson")) {
    if (routes.has(p.number)) throw new Error("Duplicate Lugar.ph route");
    routes.set(p.number, {
      code: p.number, name: p.name, source: `Lugar.ph · ${p.source_url} · Unverified`, directions: [],
    });
  }

  const trips = new Map();
  for (const { properties: p, geometry } of readFeatures("osm-preview.geojson")) {
    const key = `${p.code}/${p.label}`;
    if (geometry.type === "Point") {
      const trip = trips.get(key);
      if (!trip) throw new Error(`Missing path for ${key}`);
      trip.stops.push(p.name);
      continue;
    }
    if (geometry.type !== "LineString" || trips.has(key)) throw new Error(`Invalid path for ${key}`);
    const from = p.label.split(" · ")[1];
    const label = from && p.destination ? `${from} → ${p.destination}` : "Direction unconfirmed";
    const trip = { label, stops: [] };
    trips.set(key, trip);
    const route = routes.get(p.code);
    if (route) {
      if (!route.directions.length) throw new Error(`Overlapping route sources for ${p.code}`);
      route.directions.push(trip);
    } else {
      routes.set(p.code, {
        code: p.code, name: `Jeepney ${p.code}`, source: "OpenStreetMap · Unverified route relations",
        directions: [trip],
      });
    }
  }
  return [...routes.values()].sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
}

// Publish only the saved source snapshots. Admin drafts and disconnected
// OSM fragments must never become visible through this map.
export function unverifiedMap() {
  const paths = [];
  const stops = new Map();
  const stopIndexes = new Map();
  const trips = new Map();
  for (const { properties, geometry } of [
    ...readFeatures("lugar-cebu.geojson"), ...readFeatures("osm-preview.geojson"),
  ]) {
    const { number, code, name, osmNode } = properties;
    if (geometry.type === "LineString") {
      const path = { code: number ?? code, coordinates: geometry.coordinates, stopIndexes: [], toward: properties.destination || "" };
      paths.push(path);
      if (code) trips.set(`${code}/${properties.label}`, path);
    } else if (geometry.type === "Point" && osmNode && code) {
      // A single platform can serve multiple directions and routes.
      const stop = stops.get(osmNode) ?? { name, coordinates: geometry.coordinates, codes: [] };
      if (!stops.has(osmNode)) stopIndexes.set(osmNode, stops.size);
      trips.get(`${code}/${properties.label}`).stopIndexes.push(stopIndexes.get(osmNode));
      if (!stop.codes.includes(code)) stop.codes.push(code);
      stops.set(osmNode, stop);
    }
  }
  return { verified: false, paths, stops: [...stops.values()] };
}
