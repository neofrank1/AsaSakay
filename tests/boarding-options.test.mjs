import assert from "node:assert/strict";
import { test } from "node:test";
import { groupBoardings } from "../lib/boarding-options.ts";

test("show each route once and keep other stops, shared locations and return directions selectable", () => {
  const first = { routeCode: "22A", directionId: "out", pointId: "1", destination: "Ouano", distanceMeters: 23 };
  const shared = { ...first, routeCode: "20A", directionId: "mall", destination: "Pacific Mall" };
  const second = { ...first, pointId: "2", distanceMeters: 169 };
  const inbound = { ...first, directionId: "back", destination: "Cathedral", pointId: "3", distanceMeters: 245 };
  const rows = [first, shared, second, inbound];
  assert.deepEqual(groupBoardings(rows, ""), [[first, second, inbound], [shared]]);
  assert.deepEqual(groupBoardings(rows, "Cathedral"), [[inbound]]);
  assert.deepEqual(groupBoardings(rows, "Ouano"), [[first, second]]);
  assert.deepEqual(groupBoardings(rows, "Other"), []);
});
