import { importCatalog } from "../../lib/server/catalog.ts";
import { databaseClient } from "../connection.mjs";
import { importLugar } from "./import-lugar.mjs";
import { importOsm } from "./import-osm.mjs";

// The path importers only populate existing, empty drafts.
const db = databaseClient("admin");
try {
  const catalog = await importCatalog(db);
  const lugar = await importLugar(db);
  const osm = await importOsm(db);
  console.log("Unpublished inventory added", {
    routes: catalog.created, lugarPaths: lugar.created.length, osmPaths: osm.paths,
    boardingPoints: osm.points, links: osm.links,
  });
} finally {
  await db.$disconnect();
}
