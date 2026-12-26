import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { databaseClient } from "../db/connection.mjs";
import { importLugar } from "../db/inventory/import-lugar.mjs";
import { importOsm } from "../db/inventory/import-osm.mjs";
import snapshot from "../db/inventory/jtransit.json" with { type: "json" };
import "./setup.mjs";

const { POST: authenticate } = await import("../app/api/auth/[...all]/route.ts");
const routes = await import("../app/api/admin/routes/route.ts");
const preview = await import("../app/api/admin/preview/route.ts");
const { GET: publicPath } = await import("../app/api/directions/[id]/route.ts");
const { POST: nearby } = await import("../app/api/routes/nearby/route.ts");
const { getPrisma } = await import("../lib/server/db.ts");
const base = process.env.BETTER_AUTH_URL;

function request(path, cookie = "", body, origin = base) {
  return new Request(base + path, {
    method: body ? "POST" : "GET",
    headers: { cookie, origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function inventory(cookie, body, origin) {
  const handler = body ? routes.POST : routes.GET;
  return handler(request("/api/admin/routes", cookie, body, origin));
}

test("only provisioned administrators can maintain the inventory", async (t) => {
  const owner = databaseClient();
  const db = getPrisma("admin");
  const email = `${randomUUID()}@example.test`;
  const password = randomBytes(24).toString("hex");
  const code = `TEST-${randomUUID().slice(0, 8)}`;
  const shared = `${code}-other`;
  const pointId = `${code}-stop`;
  const draft = { action: "create", code, name: "Test route", source: "Synthetic test" };
  t.after(async () => {
    const codes = { in: [code, shared] };
    await owner.routeBoardingPoint.deleteMany({ where: { direction: { routeCode: codes } } });
    await owner.routeDirection.deleteMany({ where: { routeCode: codes } });
    await owner.boardingPoint.deleteMany({ where: { OR: [{ id: pointId }, { source: code }] } });
    await owner.route.deleteMany({ where: { code: codes } });
    await owner.user.deleteMany({ where: { email } });
    await Promise.all([owner.$disconnect(), db.$disconnect(), getPrisma().$disconnect()]);
  });

  assert.equal((await inventory()).status, 401);
  assert.equal((await inventory("", draft)).status, 401);
  const signup = await authenticate(request("/api/auth/sign-up/email", "", { email, password, name: "Test" }));
  assert.equal(signup.status, 404);
  assert.equal(await owner.user.count({ where: { email } }), 0);
  await assert.rejects(getPrisma().user.count());
  await assert.rejects(db.user.updateMany({ where: { email }, data: { isAdmin: true } }));

  const provision = () => execFileSync(process.execPath, ["db/create-admin.mjs", email, "Test Admin"], {
    input: password, stdio: "pipe",
  });
  provision();
  const login = await authenticate(request("/api/auth/sign-in/email", "", { email, password }));
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie().map((item) => item.split(";")[0]).join("; ");
  assert.ok(cookie);
  assert.equal((await inventory(cookie)).status, 200);
  assert.equal((await inventory(cookie, draft, "https://other.example")).status, 403);
  assert.equal((await inventory(cookie, { ...draft, source: " " })).status, 400);
  assert.equal((await inventory(cookie, { ...draft, active: true, verifiedOn: "2025-01-01" })).status, 201);
  assert.equal((await inventory(cookie, draft)).status, 409);
  const read = () => owner.route.findUniqueOrThrow({ where: { code } });
  assert.equal((await read()).active, false);
  assert.equal((await read()).verifiedOn, null);

  const bulk = { action: "importJTransit" };
  const listing = (routeCode, auth = cookie) => routes.GET(request(
    `/api/admin/routes?jtransit=${encodeURIComponent(routeCode)}`, auth,
  ));
  await t.test("JTransit imports only missing drafts and preserves existing records", async (t) => {
    assert.equal((await inventory("", bulk)).status, 401);
    assert.equal((await inventory(cookie, bulk, "https://other.example")).status, 403);
    assert.equal((await inventory(cookie, { ...bulk, active: true, routes: [] })).status, 400);
    assert.equal((await listing("21D", "")).status, 401);
    assert.equal((await listing("unknown")).status, 404);
    const reference = await listing("21D");
    assert.equal(reference.headers.get("cache-control"), "private, no-store");
    const listingData = await reference.json();
    assert.deepEqual(listingData.plannerPin, { name: "National Hwy & Rizal St", lat: 10.3412012, lng: 123.9479685 });
    assert.deepEqual(listingData.directions.map((d) => d.stops.length), [59, 57]);
    const noStops = await (await listing("22I")).json();
    assert.deepEqual(noStops.directions, []);
    assert.equal(noStops.plannerPin, null);

    const codes = snapshot.routes.map((item) => item.code);
    assert.equal(new Set(codes).size, 64);
    const original = await owner.route.findMany({ where: { code: { in: codes } } });
    const missing = codes.filter((code) => !original.some((route) => route.code === code));
    const where = { code: { in: missing } };
    const before = await getPrisma().publishedBoarding.count();
    try {
      const first = await inventory(cookie, bulk);
      assert.equal(first.status, 200);
      assert.deepEqual(await first.json(), { created: missing.length, skipped: original.length });
      const added = await owner.route.findMany({ where, include: { directions: true } });
      assert.equal(added.length, missing.length);
      for (const route of added) {
        assert.equal(route.active, false);
        assert.equal(route.verifiedOn, null);
        assert.deepEqual(route.directions, []);
        const item = snapshot.routes.find((item) => item.code === route.code);
        assert.ok(route.source.includes(item.source) && route.source.includes(snapshot.retrievedOn));
        if (!item.directions.length) assert.equal(route.name, `Jeepney route ${route.code}`);
        else assert.ok(route.name.includes(item.directions[0].stops[0]));
      }
      assert.equal(await getPrisma().publishedBoarding.count(), before);
      // A full import must never seed directions on unrelated, preexisting test records.
      if (!original.length) {
        const imported = await importLugar(db);
        try {
          assert.equal(imported.created.length, 40);
          assert.deepEqual(imported.skipped, []);
          const paths = await owner.routeDirection.findMany({ where: { routeCode: where.code },
            include: { boardings: true } });
          assert.equal(paths.length, 40);
          assert.ok(paths.every((row) => !row.active && !row.verifiedOn && !row.boardings.length));
          const id = paths.find((row) => row.routeCode === "01C").id;
          const url = `/api/admin/routes?directionId=${encodeURIComponent(id)}&review=1`;
          const state = await (await routes.GET(request(url, cookie))).json();
          assert.equal(state.draft.vertices.length, 286);
          for (const operation of ["verify", "publish"]) {
            assert.equal((await inventory(cookie, {
              action: "review", id, version: state.version, target: "all", operation,
              source: "Test", verifiedOn: "2025-01-01",
            })).status, 409);
          }
          const edit = { ...state.draft, vertices: state.draft.vertices.slice(1) };
          assert.equal((await inventory(cookie, { action: "saveDirection", draft: edit })).status, 200);
          assert.equal((await importLugar(db)).created.length, 0);
          const updated = await (await routes.GET(request(url, cookie))).json();
          assert.deepEqual(updated.draft.vertices, edit.vertices);
          assert.equal(await getPrisma().publishedBoarding.count(), before);
        } finally {
          await owner.routeDirection.deleteMany({ where: { routeCode: where.code } });
        }
        await t.test("OSM imports editable, unpublished variants and preserves map edits", async () => {
          const directions = { routeCode: where.code, id: { startsWith: "osm:relation:" } };
          const points = { id: { startsWith: "osm:node:" } };
          assert.equal(await owner.boardingPoint.count({ where: points }), 0);
          const result = await importOsm(db);
          try {
            assert.equal(result.created.length, 9);
            assert.deepEqual([result.paths, result.points, result.links], [18, 185, 339]);
            const rows = await owner.routeDirection.findMany({ where: directions,
              include: { boardings: { include: { point: true } } } });
            assert.equal(rows.length, 18);
            assert.equal(rows.filter((row) => row.routeCode === "MI-04A").length, 4);
            assert.ok(rows.every((row) => !row.active && !row.verifiedOn && row.boardings.every((link) =>
              !link.active && !link.verifiedOn && !link.point.active && !link.point.verifiedOn)));
            const readDraft = async (id) => (await routes.GET(request(
              `/api/admin/routes?directionId=${encodeURIComponent(id)}&review=1`, cookie,
            ))).json();
            for (const id of ["osm:relation:3171851", "osm:relation:3207109"]) {
              const { draft } = await readDraft(id);
              assert.equal(draft.stops.length, draft.code === "20A" ? 18 : 0);
              const edit = { ...draft, vertices: draft.vertices.slice(1), label: "Outbound", destination: "Test" };
              assert.equal((await inventory(cookie, { action: "saveDirection", draft: edit })).status, 200);
              assert.equal((await importOsm(db)).paths, 0);
              const saved = await readDraft(id);
              assert.deepEqual(saved.draft.vertices, edit.vertices);
              for (const operation of ["verify", "publish"]) {
                assert.equal((await inventory(cookie, {
                  action: "review", id, version: saved.version, operation, target: "all",
                  source: "Test", verifiedOn: "2025-01-01",
                })).status, 409);
              }
            }
            assert.equal(await getPrisma().publishedBoarding.count(), before);
          } finally {
            await owner.routeBoardingPoint.deleteMany({ where: { direction: directions } });
            await owner.routeDirection.deleteMany({ where: directions });
            await owner.boardingPoint.deleteMany({ where: points });
          }
        });
      }
      if (missing.length) {
        const revised = { name: "Edited", source: "Local check", active: true, verifiedOn: new Date("2025-01-01") };
        await owner.route.update({ where: { code: missing[0] }, data: revised });
      }
      const readAll = () => owner.route.findMany({ where: { code: { in: codes } }, orderBy: { code: "asc" } });
      const saved = await readAll();
      assert.deepEqual(await (await inventory(cookie, bulk)).json(), { created: 0, skipped: codes.length });
      assert.deepEqual(await readAll(), saved);
    } finally {
      await owner.route.deleteMany({ where });
    }
  });

  const verified = { active: true, verifiedOn: new Date("2025-01-01") };
  await owner.route.update({ where: { code }, data: verified });
  await owner.route.create({ data: { code: shared, name: "Other", source: draft.source, ...verified } });
  await owner.$executeRaw`
    INSERT INTO boarding_points (id, name, boarding_side, location, active, source, verified_on)
    VALUES (${pointId}, 'Shared', 'North', 'POINT(1 1)'::geography, true, 'Test', CURRENT_DATE)
  `;
  for (const routeCode of [code, shared]) {
    await owner.$executeRaw`
      INSERT INTO route_directions (id, route_code, label, destination, path, active, source, verified_on)
      VALUES (${routeCode}, ${routeCode}, 'Out', 'Test', ST_GeomFromText('LINESTRING(1 1, 1 2)', 4326),
              true, 'Test', CURRENT_DATE)
    `;
    await owner.routeBoardingPoint.create({
      data: { pointId, directionId: routeCode, sequence: 1, source: draft.source, ...verified },
    });
  }
  const review = async (id, auth = cookie) => routes.GET(request(
    `/api/admin/routes?directionId=${encodeURIComponent(id)}&review=1`, auth,
  ));
  const change = (state, operation, target, fields = {}) => ({
    action: "review", id: state.draft.id, version: state.version, operation, target, ...fields,
  });
  async function apply(state, operation, target, fields) {
    const response = await inventory(cookie, change(state, operation, target, fields));
    const result = await response.json();
    assert.equal(response.status, 200, result.error);
    return result;
  }
  async function visible() {
    const response = await nearby(request("/api/routes/nearby", "", { latitude: 1, longitude: 1 }));
    assert.equal(response.status, 200);
    return (await response.json()).filter((row) => row.routeCode.startsWith(code))
      .map((row) => row.routeCode).sort();
  }

  await t.test("direction, association and physical stop controls respect shared stops", async () => {
    assert.equal((await review(code, "")).status, 401);
    let state = await (await review(code)).json();
    const { link, point } = state.stops[0];
    assert.equal(point.uses, 2);
    const pause = change(state, "deactivate", link.key);
    assert.equal((await inventory("", pause)).status, 401);
    assert.equal((await inventory(cookie, pause, "https://other.example")).status, 403);
    assert.equal((await inventory(cookie, { ...pause, target: "point:missing" })).status, 409);
    state = await apply(state, "deactivate", link.key);
    assert.deepEqual(await visible(), [shared]);
    assert.equal(state.stops[0].point.active, true);
    assert.equal((await inventory(cookie, pause)).status, 409);
    state = await apply(state, "publish", link.key);
    assert.deepEqual(await visible(), [code, shared]);
    state = await apply(state, "deactivate", "direction");
    assert.deepEqual(await visible(), [shared]);
    state = await apply(state, "publish", "direction");
    state = await apply(state, "deactivate", point.key);
    assert.deepEqual(await visible(), []);
    assert.equal(state.stops[0].link.active, true);
    await apply(state, "publish", point.key);
    assert.deepEqual(await visible(), [code, shared]);
  });

  const publicOptions = () => getPrisma().publishedBoarding.findMany({
    where: { pointId }, select: { code: true },
  });
  assert.equal((await publicOptions()).length, 2);
  assert.equal((await inventory(cookie, { action: "deactivate", code })).status, 200);
  assert.equal((await read()).active, false);
  assert.deepEqual(await publicOptions(), [{ code: shared }]);
  await owner.route.update({ where: { code }, data: verified });
  assert.equal((await inventory(cookie, { ...draft, action: "edit", name: "Revised" })).status, 200);
  assert.equal((await read()).name, "Revised");
  assert.equal((await read()).active, false);
  assert.equal((await read()).verifiedOn, null);

  const load = (id, auth = cookie) => routes.GET(request(`/api/admin/routes?directionId=${id}`, auth));
  const save = (draft) => inventory(cookie, { action: "saveDirection", draft });
  const direction = {
    code, label: "Return", destination: "Terminus", source: code, id: null, revision: null,
    vertices: [[1, 2], [1, 1]], stops: [
      { id: null, name: "First", side: "East", point: [1, 2] },
      { id: null, name: "Second", side: "West", point: [1, 1] },
    ],
  };
  assert.equal((await load(code, "")).status, 401);
  assert.equal((await load("missing")).status, 404);
  for (const invalid of [
    { vertices: [[1, 1]] }, { vertices: [[1, 1], [1, 1]] }, { vertices: [[181, 0], [1, 0]] },
    { stops: [] }, { stops: [{ ...direction.stops[0], side: " " }] },
    { stops: [{ ...direction.stops[0], point: [1, 100] }] },
  ]) {
    assert.equal((await save({ ...direction, ...invalid })).status, 400);
  }
  const created = await save({ ...direction, active: true });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  assert.equal((await save(direction)).status, 409);
  await t.test("only local development admins can search draft stops and open their paths", async (t) => {
    const previous = process.env.NODE_ENV;
    t.after(() => {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
      process.env.BETTER_AUTH_URL = base;
    });
    const pin = { latitude: 2, longitude: 1 };
    const url = "/api/admin/preview";
    const path = url + "?directionId=" + id;
    function call(body, auth = cookie, host = new URL(base).host) {
      const req = request(body ? url : path, auth, body);
      req.headers.set("host", host);
      return body ? preview.POST(req) : preview.GET(req);
    }
    for (const body of [pin, undefined]) {
      process.env.NODE_ENV = "production";
      assert.equal((await call(body)).status, 404);
      process.env.NODE_ENV = "development";
      assert.equal((await call(body, cookie, "elsewhere.test")).status, 404);
      process.env.BETTER_AUTH_URL = "https://elsewhere.test";
      assert.equal((await call(body)).status, 404);
      process.env.BETTER_AUTH_URL = base;
      assert.equal((await call(body, "")).status, 401);
    }
    const response = await call(pin);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const rows = (await response.json()).filter((row) => row.directionId === id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].pointName, "First");
    assert.equal(rows[0].distanceMeters, 0);
    assert.equal((await call({ ...pin, radius: 2001 })).status, 400);
    const feature = await (await call()).json();
    assert.equal(feature.id, id);
    assert.deepEqual(feature.geometry.coordinates, direction.vertices);
    const results = await nearby(request("/api/routes/nearby", cookie, { ...pin, scope: "preview" }));
    assert.ok(!(await results.json()).some((row) => row.directionId === id));
    assert.equal((await publicPath(request("/api/directions/" + id, cookie), {
      params: Promise.resolve({ id }),
    })).status, 404);
    await owner.routeDirection.update({ where: { id }, data: { verifiedOn: verified.verifiedOn } });
    try {
      assert.equal((await call()).status, 404);
      assert.ok(!(await (await call(pin)).json()).some((row) => row.directionId === id));
    } finally {
      await owner.routeDirection.update({ where: { id }, data: { verifiedOn: null } });
    }
  });
  const saved = await (await load(id)).json();
  assert.deepEqual(saved.vertices, direction.vertices);
  assert.deepEqual(saved.stops.map((stop) => stop.name), ["First", "Second"]);
  const [first, second] = saved.stops;
  assert.equal((await save({ ...saved, stops: [first, first] })).status, 400);
  assert.equal((await save({ ...saved, stops: [{ ...first, id: pointId }] })).status, 409);
  assert.deepEqual(await (await load(id)).json(), saved);
  const reordered = [{ ...second, point: [1.25, 1] }, first];
  assert.equal((await save({ ...saved, stops: reordered })).status, 200);
  assert.equal((await save(saved)).status, 409);
  const edited = await (await load(id)).json();
  assert.deepEqual(edited.stops, reordered);
  assert.equal((await save({ ...edited, stops: [first] })).status, 200);
  assert.deepEqual((await (await load(id)).json()).stops, [first]);

  await owner.route.update({ where: { code }, data: verified });
  const outbound = await (await load(code)).json();
  const stop = { ...outbound.stops[0], side: "Changed" };
  assert.equal((await save({ ...outbound, source: code, stops: [stop] })).status, 200);
  assert.notEqual((await (await load(code)).json()).stops[0].id, pointId);
  assert.deepEqual((await (await load(shared)).json()).stops, outbound.stops);
  assert.deepEqual(await publicOptions(), [{ code: shared }]);
  for (const row of await owner.routeDirection.findMany({ where: { routeCode: code } })) {
    assert.equal(row.active, false);
    assert.equal(row.verifiedOn, null);
  }

  const proof = { source: code, verifiedOn: "2025-01-02" };
  const draftReview = await (await review(code)).json();
  await t.test("verification records evidence separately and edits invalidate publication", async () => {
    await inventory(cookie, { ...draft, action: "edit", name: "Changed" });
    assert.equal((await inventory(cookie, change(draftReview, "verify", "all", proof))).status, 409);
    let state = await (await review(code)).json();
    assert.equal((await inventory(cookie, change(state, "publish", "all"))).status, 409);
    for (const invalid of [{ source: " " }, { verifiedOn: "2025-02-30" }, { verifiedOn: "bad" }]) {
      const response = await inventory(cookie, change(state, "verify", "all", { ...proof, ...invalid }));
      assert.equal(response.status, 400);
    }
    assert.equal((await inventory(cookie, change(state, "verify", "all", {
      ...proof, verifiedOn: "2999-01-01",
    }))).status, 409);
    state = await apply(state, "verify", "route", proof);
    assert.equal(state.route.verifiedOn, proof.verifiedOn);
    assert.equal(state.direction.verifiedOn, null);
    assert.equal((await inventory(cookie, change(state, "publish", "direction"))).status, 409);
    state = await apply(state, "verify", "all", proof);
    for (const item of [state.route, state.direction, state.stops[0].point, state.stops[0].link]) {
      assert.equal(item.verifiedOn, proof.verifiedOn);
      assert.equal(item.source, proof.source);
      assert.equal(item.active, false);
    }
    assert.deepEqual(await visible(), [shared]);
    state = await apply(state, "publish", "all");
    assert.deepEqual(await visible(), [code, shared]);
    assert.equal((await (await review(id)).json()).direction.active, false);
    const revised = { ...state.draft.stops[0], name: "Renamed" };
    assert.equal((await save({ ...state.draft, stops: [revised] })).status, 200);
    assert.deepEqual(await visible(), [shared]);
    state = await (await review(code)).json();
    for (const item of [state.direction, state.stops[0].point, state.stops[0].link]) {
      assert.equal(item.verifiedOn, null);
      assert.equal(item.active, false);
    }
    assert.equal((await inventory(cookie, change(state, "publish", "all"))).status, 409);
  });

  await owner.user.update({ where: { email }, data: { isAdmin: false } });
  assert.throws(provision);
  assert.equal((await inventory(cookie, bulk)).status, 403);
  assert.equal((await listing("21D")).status, 403);
  assert.equal((await review(code)).status, 403);
  assert.equal((await inventory(cookie, change(draftReview, "publish", "all"))).status, 403);
  assert.equal((await load(id)).status, 403);
  assert.equal((await save(saved)).status, 403);
  assert.equal((await inventory(cookie)).status, 403);
  assert.equal((await inventory(cookie, draft)).status, 403);
  assert.equal((await authenticate(request("/api/auth/sign-out", cookie, {}))).status, 200);
  assert.equal((await inventory(cookie)).status, 401);
});
