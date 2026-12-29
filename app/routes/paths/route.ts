import { routeCatalog, unverifiedMap } from "@/db/inventory/catalog.mjs";

export function GET() {
  const names = Object.fromEntries(routeCatalog().map(({ code, name, directions }) => {
    const labels = directions.map(({ label }) => label).filter((label) => label !== "Direction unconfirmed");
    if (labels.length === 2 && labels[0].split(" → ").reverse().join(" → ") === labels[1]) {
      return [code, labels[0].replace(" → ", " ↔ ")];
    }
    return [code, labels.length ? labels.join(" · ") : name];
  }));
  return Response.json({ ...unverifiedMap(), names }, {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" },
  });
}
