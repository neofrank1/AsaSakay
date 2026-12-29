import assert from "node:assert/strict";
import { test } from "node:test";
import { unverifiedMap } from "../db/inventory/catalog.mjs";
import { nearbySuggestions, tripSegment } from "../lib/route-suggestions.ts";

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

test("direct trips follow the same path forward and clip inside a segment", () => {
  const end = [123.945, 10.329];
  const network = { verified: false, stops: [], paths: [path] };
  const [trip] = nearbySuggestions(network, pin, 100, end);
  assert.deepEqual(trip.paths, [[pin, end]]);
  assert.equal(trip.stop, undefined);
  assert.ok(trip.trip.remaining < 0.01);
  assert.deepEqual(nearbySuggestions(network, end, 100, pin), []);
  assert.deepEqual(nearbySuggestions(network, pin, 100, pin), []);
  assert.deepEqual(nearbySuggestions(network, pin, 100, [end[0], 10.331]), []);
  assert.equal(nearbySuggestions(network, pin, 300, [end[0], 10.331]).length, 1);
});

test("do not connect separate paths sharing a code or borrow a reverse platform", () => {
  const end = [123.945, 10.329];
  const network = {
    verified: false,
    paths: [
      { code: "A", coordinates: [pin, [123.939, 10.329]] },
      { code: "A", coordinates: [[123.943, 10.329], end] },
    ],
    stops: [{ name: "Reverse", coordinates: pin, codes: ["A"] }],
  };
  assert.deepEqual(nearbySuggestions(network, pin, 100, end), []);
  network.paths = [path, { ...path, coordinates: [...path.coordinates].reverse(), stopIndexes: [0] }];
  const matches = nearbySuggestions(network, pin, 100, end);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].stop, undefined);
});

test("wrap only a closed loop and keep the travel order", () => {
  const a = [123.93, 10.32], b = [123.94, 10.32], c = [123.94, 10.33];
  assert.equal(tripSegment([a, b, c], c, b, 100), undefined);
  assert.deepEqual(tripSegment([a, b, c, a], c, b, 100).path, [c, a, b]);
});

test("Guizo to Pacific Mall uses only the matching directions and platforms", () => {
  const network = unverifiedMap();
  const mall = network.stops.find((s) => s.name === "Pacific Mall Terminal");
  const matches = nearbySuggestions(network, pin, 300, mall.coordinates);
  assert.deepEqual(matches.map((row) => row.routeCode).sort(), ["20A", "21A"]);
  assert.ok(matches.every((row) => row.stop.name === "Guizo" && row.name === "Toward Pacific Mall" &&
    row.paths.length === 1 && row.trip.remaining < 10 && row.verified === false));
});
