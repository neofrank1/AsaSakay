import { readFile } from "node:fs/promises";
import { databaseClient } from "../connection.mjs";
import { insertOsmDrafts, osmDrafts } from "./import-osm.mjs";

const database = "asasakay_demo";
if (process.env.DB_NAME !== database || !["127.0.0.1", "localhost", "::1"].includes(process.env.DB_HOST || "127.0.0.1")) {
  throw new Error("Use DB_NAME=asasakay_demo on localhost only.");
}

// Only the saved fixture is copied. Never read admin accounts or private edits.
const file = new URL("osm-preview.geojson", import.meta.url);
const paths = osmDrafts(JSON.parse(await readFile(file, "utf8"))).filter((d) => d.stops.length);
const codes = [...new Set(paths.map((d) => d.code))];
const db = databaseClient("admin");
try {
  const result = await db.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw`SELECT current_database() AS name`;
    if (row.name !== database) throw new Error("Unexpected database");
    if (await tx.route.count() || await tx.boardingPoint.count()) {
      throw new Error("The demo inventory must be empty. Keep the existing copy or seed a fresh database.");
    }
    await tx.route.createMany({ data: codes.map((code) => ({
      code, name: `Jeepney ${code}`, source: "Local test fixture · Unverified OpenStreetMap data",
    })) });
    const inserted = await insertOsmDrafts(tx, paths);
    if (inserted.skipped.length || !inserted.links) throw new Error("Incomplete demo inventory");

    // Exercise the normal published_boardings view using a synthetic date in this isolated copy.
    const data = { active: true, verifiedOn: new Date("2000-01-01T00:00:00Z") };
    await tx.route.updateMany({ data });
    await tx.routeDirection.updateMany({ data });
    await tx.boardingPoint.updateMany({ data });
    await tx.routeBoardingPoint.updateMany({ data });
    if (await tx.publishedBoarding.count() !== inserted.links) throw new Error("Demo view is incomplete");
    return inserted;
  }, { isolationLevel: "Serializable", timeout: 30000 });
  console.log("Local demo only · Unverified stops", result);
} finally {
  await db.$disconnect();
}
