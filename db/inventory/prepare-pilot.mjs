import { databaseClient } from "../connection.mjs";

const admin = databaseClient("admin");
try {
  const { count } = await admin.route.createMany({
    data: [{
      code: "21D",
      name: "Mandaue City ↔ Cebu City",
      source: "OpenStreetMap relations 3210109 and 3211723 · Incomplete paths. Check both variants locally.",
      active: false,
    }],
    skipDuplicates: true,
  });
  console.log(count ? "Created unpublished 21D draft." : "21D already exists. No changes made.");
} finally {
  await admin.$disconnect();
}
