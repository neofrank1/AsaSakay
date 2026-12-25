// Public listings are leads. Only the reviewer can supply a path or a boarding side.
import inventory from "./jtransit.json" with { type: "json" };
import { databaseClient } from "../connection.mjs";

const candidate = inventory.routes.find((route) => route.code === "21D");
if (inventory.kind !== "unverified" || !candidate?.source) throw new Error("Missing 21D reference");

const admin = databaseClient("admin");
try {
  const { count } = await admin.route.createMany({
    data: [{
      code: candidate.code,
      name: "Mandaue City ↔ Cebu City",
      source: `${candidate.source} · ${inventory.retrievedOn} · Unverified listing. Check both variants locally.`,
      active: false,
    }],
    skipDuplicates: true,
  });
  console.log(count ? "Created unpublished 21D draft." : "21D already exists. No changes made.");
  for (const { label, stops } of candidate.directions) {
    console.log(`${label} · ${stops.length} references · ${stops[0]} → ${stops.at(-1)}`);
  }
} finally {
  await admin.$disconnect();
}
