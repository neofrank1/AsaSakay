import assert from "node:assert/strict";
import "./setup.mjs";
import { test } from "node:test";
import { databaseClient } from "../db/connection.mjs";
import fixture from "../db/tests/synthetic.json" with { type: "json" };

const { POST } = await import("../app/api/routes/nearby/route.ts");
const { GET } = await import("../app/api/directions/[id]/route.ts");
const { getPrisma } = await import("../lib/server/db.ts");
const { homepageScope } = await import("../lib/server/preview.ts");

test("the homepage demo requires local development, a matching host and explicit opt-in", (t) => {
  const saved = { NODE_ENV: process.env.NODE_ENV, LOCAL_ROUTE_DEMO: process.env.LOCAL_ROUTE_DEMO };
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const local = new Headers({ host: "localhost:3000" });
  process.env.NODE_ENV = "development";
  delete process.env.LOCAL_ROUTE_DEMO;
  assert.equal(homepageScope(local), "public");
  assert.throws(() => getPrisma("demo"), /disabled/);
  process.env.LOCAL_ROUTE_DEMO = "true";
  assert.equal(homepageScope(local), "demo");
  assert.equal(homepageScope(new Headers({ host: "example.test" })), "public");
  assert.equal(homepageScope(new Headers({ host: "localhost:3000", origin: "https://example.test" })), "public");
  process.env.NODE_ENV = "production";
  assert.equal(homepageScope(local), "public");
  assert.throws(() => getPrisma("demo"), /disabled/);
});

async function search(input, status = 200) {
  const response = await POST(new Request("http://localhost/api/routes/nearby", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof input === "string" ? input : JSON.stringify(input),
  }));
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store");
  return response.json();
}

async function direction(id, status = 200) {
  const request = new Request(`http://localhost/api/directions/${encodeURIComponent(id)}`);
  const response = await GET(request, { params: Promise.resolve({ id }) });
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store");
  if (status === 200) assert.equal(response.headers.get("content-type"), "application/geo+json");
  return response.json();
}

const middle = { latitude: 0, longitude: 0.01 };

test("nearby searches and direction paths use the published inventory", async (t) => {
  const owner = databaseClient();
  t.after(() => owner.$disconnect());
  t.after(() => getPrisma().$disconnect());

  await t.test("rejects malformed JSON, invalid coordinates, radii and filters", async () => {
    for (const input of [
      "{", null, [], {}, { latitude: 0 }, { ...middle, latitude: "0" },
      { ...middle, longitude: null }, { ...middle, latitude: -91 }, { ...middle, longitude: 181 },
      ...[0, -1, 2001, null, "300"].map((radius) => ({ ...middle, radius })),
      ...[false, null, "a\0b"].map((destination) => ({ ...middle, destination })),
    ]) {
      await search(input, 400);
    }
    assert.deepEqual(await search({ latitude: 90, longitude: -180, radius: 2000 }), []);
  });

  await t.test("matches stops, not a passing route, and keeps distinct directions", async () => {
    assert.deepEqual(await search({ latitude: 0, longitude: 0.005 }), []);
    const options = await search(middle);
    assert.equal(options.length, 2);
    assert.deepEqual(options[0], {
      routeCode: "TEST-01", routeName: fixture.name, directionId: "test-01-out",
      directionLabel: "Outbound", destination: "Test East", pointId: "test-middle",
      pointName: "Middle", boardingSide: "South", ...middle, distanceMeters: 0,
    });
    assert.equal(options[1].pointId, "test-north");
    assert.equal(options[1].boardingSide, "North");
    assert.equal(options[1].destination, "Test West");
    assert.ok(options[1].distanceMeters > 110 && options[1].distanceMeters < 111);
    for (const [index, option] of options.entries()) {
      const path = await direction(option.directionId);
      assert.equal(path.type, "Feature");
      assert.equal(path.id, fixture.directions[index].id);
      assert.equal(path.properties.destination, option.destination);
      assert.deepEqual(path.geometry, fixture.directions[index].path);
    }
    await direction("unknown", 404);
    assert.deepEqual(await search({ ...middle, destination: " test WEST " }), [options[1]]);
    assert.deepEqual(await search({ ...middle, destination: "  " }), options);
    assert.deepEqual(await search({ ...middle, destination: "%' OR TRUE --" }), []);
    assert.deepEqual(await search({ ...middle, radius: 100 }), [options[0]]);
  });

  await t.test("both endpoints hide inactive and unverified records at every level", async () => {
    for (const [model, where] of [
      ["route", { code: fixture.code }],
      ["routeDirection", { id: "test-01-back" }],
      ["boardingPoint", { id: "test-north" }],
      ["routeBoardingPoint", { pointId: "test-north" }],
    ]) {
      for (const data of [{ active: false }, { verifiedOn: null }]) {
        const { count } = await owner[model].updateMany({ where, data });
        try {
          assert.equal(count, 1);
          assert.deepEqual(await search({ ...middle, destination: "Test West" }), []);
          await direction("test-01-back", 404);
        } finally {
          await owner[model].updateMany({
            where, data: { active: true, verifiedOn: new Date(fixture.verifiedOn) },
          });
        }
      }
    }
    await direction("test-01-back");
  });

  await t.test("includes the 300 m boundary and orders by distance then stable IDs", async () => {
    const origin = { latitude: 0, longitude: 1 };
    const points = [
      ["test-c", 299], ["test-a", 300], ["test-b", 299], ["test-d", 301],
      ["test-e", 300.0000001],
    ];
    const pointIds = points.map(([id]) => id);
    await owner.$transaction(async (tx) => {
      for (const [index, [id, meters]] of points.entries()) {
        await tx.$executeRaw`
          INSERT INTO boarding_points (id, name, boarding_side, location, active, source, verified_on)
          VALUES (${id}, 'Boundary', 'South',
                  ST_Project('POINT(1 0)'::geography, ${meters}::float8, radians(90)),
                  true, 'Synthetic test', CURRENT_DATE)
        `;
        await tx.routeBoardingPoint.create({
          data: { directionId: "test-01-out", pointId: id, sequence: index + 3,
            active: true, source: fixture.source, verifiedOn: new Date(fixture.verifiedOn) },
        });
      }
    });
    try {
      const results = await search(origin);
      assert.deepEqual(results.map((r) => r.pointId), ["test-b", "test-c", "test-a"]);
      assert.deepEqual(results.map((r) => r.distanceMeters), [299, 299, 300]);
      assert.equal((await search({ ...origin, radius: 302 })).length, points.length);
    } finally {
      await owner.$transaction([
        owner.routeBoardingPoint.deleteMany({ where: { pointId: { in: pointIds } } }),
        owner.boardingPoint.deleteMany({ where: { id: { in: pointIds } } }),
      ]);
    }
  });
});
