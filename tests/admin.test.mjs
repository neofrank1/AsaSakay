import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { databaseClient } from "../db/connection.mjs";
import "./setup.mjs";

const { POST: authenticate } = await import("../app/api/auth/[...all]/route.ts");
const routes = await import("../app/api/admin/routes/route.ts");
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

  await owner.user.update({ where: { email }, data: { isAdmin: false } });
  assert.throws(provision);
  assert.equal((await load(id)).status, 403);
  assert.equal((await save(saved)).status, 403);
  assert.equal((await inventory(cookie)).status, 403);
  assert.equal((await inventory(cookie, draft)).status, 403);
  assert.equal((await authenticate(request("/api/auth/sign-out", cookie, {}))).status, 200);
  assert.equal((await inventory(cookie)).status, 401);
});
