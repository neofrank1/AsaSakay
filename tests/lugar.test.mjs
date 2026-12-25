import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { lugarDrafts } from "../db/inventory/import-lugar.mjs";

const collection = JSON.parse(await readFile("db/inventory/lugar-cebu.geojson", "utf8"));

test("Lugar.ph matches 40 distinct codes and preserves travel order without creating stops", () => {
  const drafts = lugarDrafts(collection);
  assert.equal(drafts.length, 40);
  assert.equal(drafts.filter(({ label }) => label.includes("OpenStreetMap")).length, 27);
  assert.equal(drafts.filter(({ label }) => label.includes("DOTC archive")).length, 13);
  assert.ok(!drafts.some(({ code }) => code === "21D"));
  for (const draft of drafts) {
    const { coordinates } = collection.features.find((f) => f.properties.number === draft.code).geometry;
    const expected = coordinates.filter((p, i) => !i || p.join() !== coordinates[i - 1].join());
    assert.deepEqual(draft.vertices, expected);
    assert.deepEqual(draft.stops, []);
    assert.match(draft.source, /ODbL/);
  }
});

test("Lugar.ph rejects duplicate, invalid, degenerate and ambiguous paths", () => {
  const [feature] = collection.features;
  const read = (...features) => lugarDrafts({ ...collection, features });
  assert.throws(() => read(feature, feature), /Duplicate/);
  for (const geometry of [
    { type: "Point", coordinates: [123, 10] },
    { type: "LineString", coordinates: [[10, 123], [10, 124]] },
    { type: "LineString", coordinates: [[123, 10], [123, 10]] },
  ]) assert.throws(() => read({ ...feature, geometry }));
});
