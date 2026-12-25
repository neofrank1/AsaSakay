import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import "./setup.mjs";
import { inspect, trace } from "../db/inventory/inspect-osm.mjs";
import inventory from "../db/inventory/jtransit.json" with { type: "json" };

const { readRouteFile } = await import("../lib/route-geojson.ts");
const { validateDirection } = await import("../lib/direction.ts");

function way(id, ...nodes) {
  return { type: "way", id, nodes, geometry: nodes.map((n) => ({ lon: 123 + n / 100, lat: 10 })) };
}

test("orient connected streets by node ID without bridging gaps or inventing a return", () => {
  const a = way(1, 2, 1), b = way(2, 2, 3), c = way(3, 4, 3);
  assert.deepEqual(trace([a, b, c]), [[123.01, 10], [123.02, 10], [123.03, 10], [123.04, 10]]);
  assert.equal(trace([a, c]), null);
  assert.equal(trace([a, a]), null);
  assert.equal(trace([a, { ...b, nodes: [10, 3] }]), null);
  assert.throws(() => trace([a, { ...b, geometry: a.geometry.toReversed() }]), /Conflicting/);
});

test("preserve platform order, excluding exit-only nodes, stop positions and ambiguous terminal entries", () => {
  const roles = ["platform_entry_only", "stop", "platform", "platform_exit_only", "platform_entry_only"];
  const relation = {
    type: "relation", id: 100, tags: { type: "route", route: "bus", ref: "21A", "public_transport:version": "2" },
    members: [...roles.map((role, ref) => ({ type: "node", ref, role })),
      ...[1, 2].map((ref) => ({ type: "way", role: "", ref }))],
  };
  const data = {
    osm3s: { timestamp_osm_base: "2026-12-25" },
    elements: [relation, way(1, 1, 2), way(2, 2, 3), ...roles.map((_, id) => ({
      type: "node", id, lon: 123, lat: 10, tags: { public_transport: "platform", name: "Test" },
    }))],
  };
  const codes = ["21A", "21D"];
  const result = inspect(data, codes);
  assert.deepEqual(result.preview.slice(1).map((f) => f.properties.osmNode), [0, 2]);
  assert.deepEqual(result.coverage.get("21D"), []);
  assert.throws(() => inspect({ ...data, remark: "timeout" }, codes), /timeout/);
  relation.members.at(-1).role = "backward";
  assert.equal(inspect(data, codes).preview.length, 0);
});

test("Phase 6B splits the remaining 24 codes into previews, fragments and unmatched codes", async () => {
  const load = async (file) => JSON.parse(await readFile(`db/inventory/${file}.geojson`, "utf8"));
  const codes = inventory.routes.map((route) => route.code);
  const lugar = new Set((await load("lugar-cebu")).features.map((f) => f.properties.number));
  const preview = await load("osm-preview");
  const drafts = readRouteFile(preview, codes, "osm-preview.geojson");
  assert.equal(drafts.length, 18);
  const connected = new Set(drafts.map((draft) => draft.code));
  assert.equal(connected.size, 9);
  assert.ok(drafts.every((d) => !lugar.has(d.code) && d.vertices.length >= 2 && validateDirection(d)));
  const stops = drafts.flatMap((draft) => draft.stops);
  assert.equal(stops.length, 339);
  assert.ok(stops.every((stop) => !stop.side && stop.id === null));
  const points = preview.features.filter((f) => f.geometry.type === "Point");
  assert.equal(new Set(points.map((f) => f.properties.osmNode)).size, 185);
  const partial = await load("osm-fragments");
  const held = new Set(partial.features.map((f) => f.properties.code));
  assert.deepEqual([...held].sort(), ["21D", "22I", "23", "23D", "25", "44"]);
  assert.ok(partial.features.every((f) => f.geometry.type === "MultiLineString" &&
    f.geometry.coordinates.length === f.properties.ways.length));
  assert.throws(() => readRouteFile(partial, codes, "osm-fragments.geojson"));
  assert.equal(codes.filter((c) => !lugar.has(c) && !connected.has(c) && !held.has(c)).length, 9);
});
