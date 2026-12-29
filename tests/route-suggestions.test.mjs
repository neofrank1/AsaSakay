import assert from "node:assert/strict";
import { test } from "node:test";
import { unverifiedMap } from "../db/inventory/catalog.mjs";
import { nearbySuggestions } from "../lib/route-suggestions.ts";

const pin = [123.937, 10.329];
const path = { code: "A", coordinates: [[123.93, 10.329], [123.95, 10.329]] };

test("match the interior of a path without inventing a boarding point", () => {
  const network = { verified: false, paths: [path], stops: [], names: { A: "Route A" } };
  const [row] = nearbySuggestions(network, pin, 100);
  assert.equal(row.verified, false);
  assert.equal(row.name, "Route A");
  assert.equal(row.stop, undefined);
  assert.ok(row.distanceMeters < 0.01);
  assert.deepEqual(nearbySuggestions(network, [123.97, 10.329], 300), []);
  assert.deepEqual(nearbySuggestions(network, [123.937, 10.330], 100), []);
  assert.equal(nearbySuggestions(network, [123.937, 10.330], 300).length, 1);
});

test("rank by nearest in-range stop, combining variants without duplicating routes", () => {
  const network = {
    verified: false,
    paths: [path, { ...path, coordinates: [...path.coordinates].reverse() },
      { code: "B", coordinates: [pin, pin] }],
    stops: [
      { name: "Far", coordinates: [123.937, 10.331], codes: ["A"] },
      { name: "Near", coordinates: [123.937, 10.330], codes: ["A"] },
    ],
  };
  const matches = nearbySuggestions(network, pin, 300);
  assert.deepEqual(matches.map((item) => item.routeCode), ["B", "A"]);
  assert.equal(matches[1].stop.name, "Near");
  assert.equal(matches[1].paths.length, 2);
  assert.equal(Math.round(matches[1].distanceMeters), 111);
  assert.ok(nearbySuggestions(network, pin, 100).every((item) => !item.stop));
});

test("Guizo returns five distinct unverified suggestions from the public catalog", () => {
  const network = unverifiedMap();
  const results = nearbySuggestions(network, pin, 300);
  assert.deepEqual(results.map((item) => item.routeCode), ["20A", "21A", "22A", "22D", "MI-04A"]);
  assert.ok(results.every((item) => !item.verified && item.stop && item.distanceMeters <= 300));
  assert.equal(nearbySuggestions(network, pin, 100).length, 4);
  assert.deepEqual(nearbySuggestions(network, [0, 0], 2000), []);
});
