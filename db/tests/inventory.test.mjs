import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { databaseClient } from "../connection.mjs";

if (process.env.DB_NAME !== "asasakay_test") {
  throw new Error("Run against the dedicated asasakay_test database only");
}

const fixture = "db/tests/synthetic.json";
function run(...args) {
  return execFileSync(process.execPath, args, { encoding: "utf8", stdio: "pipe" });
}

test("migrations and route imports are repeatable", async (t) => {
  execFileSync("npm", ["run", "db:migrate"], { stdio: "inherit" });
  execFileSync("npm", ["run", "db:migrate"], { stdio: "inherit" });
  run("db/import.mjs", fixture);
  run("db/import.mjs", fixture);

  const owner = databaseClient();
  const app = databaseClient("public");
  t.after(() => owner.$disconnect());
  t.after(() => app.$disconnect());

  const [{ applied }] = await owner.$queryRaw`
    SELECT count(*)::int AS applied FROM _prisma_migrations
    WHERE migration_name = '0001_route_inventory' AND finished_at IS NOT NULL
      AND rolled_back_at IS NULL
  `;
  assert.equal(applied, 1);

  const rows = await app.$queryRaw`
    SELECT label, boarding_side, ST_AsText(path) AS path
    FROM published_boardings WHERE code = 'TEST-01' ORDER BY label, sequence
  `;
  assert.deepEqual(rows.map((r) => [r.label, r.boarding_side]), [
    ["Inbound", "North"], ["Outbound", "South"], ["Outbound", "South"],
  ]);
  assert.notEqual(rows[0].path, rows[1].path);

  await t.test("the pilot draft stays private and never replaces existing work", async () => {
    const where = { code: "21D" };
    const existing = await owner.route.findUnique({ where });
    const prepare = () => run("db/inventory/prepare-pilot.mjs");
    if (existing) {
      prepare();
      assert.deepEqual(await owner.route.findUnique({ where }), existing);
      return;
    }
    try {
      prepare();
      const draft = await owner.route.findUniqueOrThrow({ where, include: { directions: true } });
      assert.equal(draft.active, false);
      assert.equal(draft.verifiedOn, null);
      assert.deepEqual(draft.directions, []);
      const edited = await owner.route.update({ where, data: { name: "Reviewed locally" } });
      prepare();
      assert.deepEqual(await owner.route.findUnique({ where }), edited);
      assert.equal(await app.publishedBoarding.count({ where }), 0);
    } finally {
      await owner.route.deleteMany({ where });
    }
  });

  await t.test("Prisma reads published boardings with the restricted role", async () => {
    const results = await app.publishedBoarding.findMany({
      where: { code: "TEST-01" },
      orderBy: [{ label: "asc" }, { sequence: "asc" }],
    });
    assert.deepEqual(results.map((r) => r.pointId), ["test-north", "test-west", "test-middle"]);
    assert.equal(results[0].boardingSide, "North");
    const [point] = await app.$queryRaw`
      SELECT ST_X(location::geometry) AS lng
      FROM published_boardings WHERE point_id = ${results[0].pointId}
    `;
    assert.equal(point.lng, 0.01);
  });

  await t.test("runtime can only read the published inventory", async () => {
    for (const operation of [
      app.$executeRaw`SELECT * FROM routes`,
      app.$executeRaw`DELETE FROM routes WHERE false`,
      app.$executeRaw`SELECT * FROM _prisma_migrations`,
      app.$executeRaw`CREATE TABLE public.forbidden (id int)`,
    ]) {
      await assert.rejects(operation, (error) => error.meta?.code === "42501" ||
        error.meta?.driverAdapterError?.cause?.originalCode === "42501");
    }
  });

  await t.test("inactive and unverified records cannot be published", async () => {
    const rollback = new Error("Rollback test changes");
    for (const [model, where] of [
      ["route", { code: "TEST-01" }],
      ["routeDirection", { id: "test-01-out" }],
      ["boardingPoint", { id: "test-west" }],
      ["routeBoardingPoint", { pointId: "test-west" }],
    ]) {
      for (const data of [{ active: false }, { verifiedOn: null }]) {
        await assert.rejects(owner.$transaction(async (tx) => {
          const { count } = await tx[model].updateMany({ where, data });
          assert.equal(count, 1);
          assert.equal(await tx.publishedBoarding.count({ where: { pointId: "test-west" } }), 0, model);
          throw rollback;
        }), (error) => error === rollback);
      }
    }
  });

  await t.test("invalid snapshots roll back all changes", async () => {
    const dir = await mkdtemp(join(tmpdir(), "asasakay-test-"));
    const path = join(dir, "invalid.json");
    try {
      const data = JSON.parse(await readFile(fixture, "utf8"));
      data.name = "Should roll back";
      const points = data.directions[1].points;
      points.push(points[0]);
      await writeFile(path, JSON.stringify(data));
      assert.throws(() => run("db/import.mjs", path), /P2002|Unique constraint/);
      points.pop();
      points[0].coordinates = [0, 91];
      await writeFile(path, JSON.stringify(data));
      assert.throws(() => run("db/import.mjs", path), /WGS84/);
      const route = await owner.route.findUniqueOrThrow({ where: { code: "TEST-01" } });
      assert.equal(route.name, "Fictional test shuttle");
    } finally {
      await rm(dir, { recursive: true });
    }
  });
});
