// Offline Phase 6B audit. No database connection or publication path.
import { readFile, writeFile } from "node:fs/promises";
import { coordinate } from "../../lib/direction.ts";
// Scope of the regional query in cebu-routes.overpassql, including unmapped references.
export const auditCodes = [
  "04B", "04H", "04M", "15", "20A", "20B", "21A", "21D", "22A", "22D", "22G", "22I",
  "23", "23D", "24", "24G", "25", "44", "46", "MI-01A", "MI-02B", "MI-03A", "MI-03B", "MI-04A",
];

function position({ lon, lat }) {
  const point = [lon, lat];
  if (!coordinate(point)) throw new Error("Invalid OSM coordinate");
  return point;
}

// Keep the supplied travel order. Orient each street by its shared endpoint
// with the next street. Never bridge a gap or synthesize a return direction.
export function trace(ways) {
  if (ways.length < 2) return null;
  const vertices = [];
  let end;
  for (const [index, way] of ways.entries()) {
    const { nodes, geometry } = way;
    if (nodes.length < 2 || geometry.length !== nodes.length) throw new Error(`Incomplete way ${way.id}`);
    const first = nodes[0], last = nodes.at(-1);
    if (!index) {
      const next = ways[1].nodes;
      const endpoints = [next[0], next.at(-1)];
      if (endpoints.includes(first) === endpoints.includes(last)) return null;
      end = endpoints.includes(first) ? last : first;
    }
    if (first === last || (first !== end && last !== end)) return null;
    const points = geometry.map(position);
    if (last === end) points.reverse();
    const joint = vertices.at(-1);
    if (joint && (joint[0] !== points[0][0] || joint[1] !== points[0][1])) {
      throw new Error(`Conflicting coordinates for node ${end}`);
    }
    end = last === end ? first : last;
    for (const point of points) {
      const previous = vertices.at(-1);
      if (!previous || previous[0] !== point[0] || previous[1] !== point[1]) vertices.push(point);
    }
  }
  return vertices.length >= 2 ? vertices : null;
}

export function inspect(data, codes) {
  if (data.remark || !data.osm3s?.timestamp_osm_base || !data.elements.length) {
    throw new Error(data.remark || "Incomplete Overpass response");
  }
  const index = (type) => new Map(data.elements.filter((e) => e.type === type).map((e) => [e.id, e]));
  const ways = index("way"), nodes = index("node");
  const preview = [], fragments = [], coverage = new Map([...codes].sort().map((code) => [code, []]));
  for (const { id, tags, members } of index("relation").values()) {
    const ref = tags.ref;
    const code = ref === "21D odd" || ref === "21D even" ? "21D" : ref;
    if (!coverage.has(code)) continue;
    if (tags.type !== "route" || tags.route !== "bus") throw new Error(`Review transport mode for ${id}`);
    if (!members) throw new Error(`Missing members for ${id}. Check the query filter.`);
    const streets = members.filter((member) => member.type === "way");
    const parts = streets.map((member) => {
      const way = ways.get(member.ref);
      if (!way?.geometry || !way.nodes) throw new Error(`Missing geometry for way ${member.ref}`);
      return way;
    });
    const source = `https://www.openstreetmap.org/relation/${id} · © OpenStreetMap contributors, ODbL · Unverified`;
    const path = tags["public_transport:version"] === "2" && streets.every((m) => !m.role) &&
      !members.some((m) => m.type === "relation") && trace(parts);
    if (!path) {
      if (parts.length) fragments.push({
        type: "Feature", properties: { code, ref, source, ways: streets.map(({ ref, role }) => [ref, role]) },
        geometry: { type: "MultiLineString", coordinates: parts.map((w) => w.geometry.map(position)) },
      });
      coverage.get(code).push({ id, ref, status: "inspect ways" });
      continue;
    }
    const label = `OSM ${id}${tags.from ? " · " + tags.from : ""}`;
    preview.push({
      type: "Feature", properties: { code, label, destination: tags.to ?? "", source },
      geometry: { type: "LineString", coordinates: path },
    });
    const platforms = members.filter((m) => m.type === "node" && m.role.startsWith("platform"));
    let count = 0;
    for (const [i, member] of platforms.entries()) {
      if (member.role !== "platform" && member.role !== "platform_entry_only") continue;
      // An entry-only marker at the final terminal needs manual direction review.
      if (member.role === "platform_entry_only" && i === platforms.length - 1) continue;
      const node = nodes.get(member.ref);
      if (!node) throw new Error(`Missing platform ${member.ref}`);
      if (node.tags?.public_transport !== "platform" || !node.tags.name || node.tags.bus === "no") continue;
      preview.push({
        type: "Feature", properties: {
          code, label, name: node.tags.name, side: "", osmNode: node.id, role: member.role,
        },
        geometry: { type: "Point", coordinates: position(node) },
      });
      count++;
    }
    coverage.get(code).push({ id, ref, status: "preview", platforms: count });
  }
  if (!preview.length && !fragments.length) throw new Error("No matching OSM routes");
  return { coverage, preview, fragments };
}

if (import.meta.main) {
  if (process.argv.length !== 3) throw new Error("Supply the saved Overpass JSON response");
  const data = JSON.parse(await readFile(process.argv[2], "utf8"));
  const lugar = JSON.parse(await readFile(new URL("lugar-cebu.geojson", import.meta.url), "utf8"));
  const codes = new Set(auditCodes);
  for (const { properties } of lugar.features) codes.delete(properties.number);
  const { coverage, preview, fragments } = inspect(data, codes);
  const metadata = {
    type: "FeatureCollection", status: "unverified", timestamp: data.osm3s.timestamp_osm_base,
    attribution: "© OpenStreetMap contributors", license: "https://opendatacommons.org/licenses/odbl/1-0/",
  };
  for (const [name, features] of [["preview", preview], ["fragments", fragments]]) {
    const rows = features.map((feature) => JSON.stringify(feature));
    const json = JSON.stringify(metadata).slice(0, -1) + ',"features":[\n' + rows.join(",\n") + "\n]}\n";
    await writeFile(new URL(`osm-${name}.geojson`, import.meta.url), json);
  }
  for (const [code, matches] of coverage) {
    console.log(code, matches.map((m) => `${m.id} (${m.status}, ${m.platforms ?? "–"} platforms)`).join(", ") || "No match");
  }
}
