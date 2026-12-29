import { unverifiedMap } from "@/db/inventory/catalog.mjs";

export function GET() {
  return Response.json(unverifiedMap(), {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" },
  });
}
