import assert from "node:assert/strict";
import { test } from "node:test";
import "./setup.mjs";

const { readRouteFile } = await import("../lib/route-geojson.ts");
const { validateDirection } = await import("../lib/direction.ts");
const feature = (type, coordinates, properties = {}) => ({
  type: "Feature",
  properties: { code: "21D", label: "Outbound", ...properties },
  geometry: { type, coordinates },
});
const read = (...features) =>
  readRouteFile({ type: "FeatureCollection", features }, ["21D", "22I"], "survey.geojson");
const path = feature("LineString", [[123, 10], [124, 11]], {
  destination: "Test", source: "Survey", verifiedOn: "2020-01-01", active: true, id: "private",
});
const point = feature("Point", [123, 10], { name: "A", side: "West", id: "active" });

test("route files keep travel order, separate trips and never inherit review state or IDs", () => {
  const [outbound, inbound, other] = read(
    point, feature("Point", [123, 11], { label: "Inbound" }), path,
    feature("LineString", [[123, 12], [124, 13]], { code: "22I" }),
    feature("Point", [124, 11], { name: "B", side: "East" }),
  );
  assert.equal(validateDirection(outbound), null);
  assert.equal(outbound.id, null);
  assert.equal(outbound.revision, null);
  assert.equal(outbound.source, "Survey");
  assert.equal(outbound.active, undefined);
  assert.equal(outbound.verifiedOn, undefined);
  assert.deepEqual(outbound.stops.map(({ name, id }) => [name, id]), [["A", null], ["B", null]]);
  assert.deepEqual(outbound.vertices, path.geometry.coordinates);
  assert.equal(inbound.label, "Inbound");
  assert.deepEqual(inbound.vertices, []);
  assert.equal(inbound.stops[0].side, "");
  assert.equal(other.code, "22I");
  assert.deepEqual(other.stops, []);
  assert.ok(validateDirection(inbound));
  assert.ok(validateDirection(other));
});

test("reject invalid or ambiguous geometry instead of guessing", () => {
  assert.throws(() => read(path, path), /Multiple paths/);
  assert.throws(() => read(feature("Point", [10, 123])), /Check feature/);
  assert.throws(() => read(feature("Point", ["123", 10])), /Check feature/);
  assert.throws(() => read(feature("LineString", [[123, 10]])), /Check the path/);
  assert.throws(() => read(feature("Polygon", [])), /Check feature/);
  assert.throws(() => read(feature("Point", [123, 10], { code: "unknown" })), /known route code/);
  assert.throws(() => read(), /FeatureCollection/);
});
