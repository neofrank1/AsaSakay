import assert from "node:assert/strict";
import { test } from "node:test";
import { routeCatalog, unverifiedMap } from "../inventory/catalog.mjs";

test("public map shows only catalog paths and unique unverified platforms", () => {
  const { verified, paths, stops } = unverifiedMap();
  assert.equal(verified, false);
  const codes = new Set(routeCatalog().map((route) => route.code));
  assert.equal(codes.size, 49);
  assert.equal(paths.length, 58);
  assert.deepEqual(new Set(paths.map((path) => path.code)), codes);
  assert.equal(stops.length, 185);
  assert.equal(new Set(stops.flatMap((point) => point.codes)).size, 8);
  for (const stop of stops) {
    assert.deepEqual(Object.keys(stop).sort(), ["codes", "coordinates", "name"]);
    assert.equal(new Set(stop.codes).size, stop.codes.length);
    assert.ok(stop.codes.every((code) => codes.has(code)));
    assert.ok(stop.coordinates.every(Number.isFinite));
  }
  for (const path of paths) {
    assert.deepEqual(Object.keys(path).sort(), ["code", "coordinates", "stopIndexes", "toward"]);
    assert.ok(path.stopIndexes.every((index) => stops[index].codes.includes(path.code)));
    assert.ok(path.coordinates.length > 1);
    assert.ok(path.coordinates.every(([lng, lat]) => lng > 123 && lng < 125 && lat > 10 && lat < 11));
  }
});
