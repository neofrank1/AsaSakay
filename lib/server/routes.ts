import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/server/db";

type NearbySearch = {
  latitude: number;
  longitude: number;
  radius: number;
  destination: string | null;
};

type Direction = {
  routeCode: string;
  routeName: string;
  directionId: string;
  directionLabel: string;
  destination: string;
};

export type NearbyBoarding = Direction & {
  pointId: string;
  pointName: string;
  boardingSide: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
};

type DirectionPath = Direction & {
  geometry: { type: "LineString"; coordinates: [number, number][] };
};

export type SearchScope = "public" | "demo" | "preview";

// Only the local admin preview can include drafts. Keep deliberately paused
// records (verified but inactive) out of both the list and the map.
function inventory(scope: SearchScope) {
  if (scope !== "preview") return { db: getPrisma(scope), rows: Prisma.sql`published_boardings` };
  return {
    db: getPrisma("admin"),
    rows: Prisma.sql`(
      SELECT r.code, r.name AS route_name, d.id AS direction_id, d.label, d.destination, d.path,
             p.id AS point_id, p.name AS point_name, p.boarding_side, p.location
      FROM routes r
      JOIN route_directions d ON d.route_code = r.code
      JOIN route_boarding_points link ON link.direction_id = d.id
      JOIN boarding_points p ON p.id = link.point_id
      WHERE (r.active OR r.verified_on IS NULL) AND (d.active OR d.verified_on IS NULL)
        AND (link.active OR link.verified_on IS NULL) AND (p.active OR p.verified_on IS NULL)
    )`,
  };
}

export function findNearbyBoardings({ latitude, longitude, radius, destination }: NearbySearch, scope: SearchScope = "public") {
  const { db, rows } = inventory(scope);
  return db.$queryRaw<NearbyBoarding[]>`
    WITH origin AS (
      SELECT ST_SetSRID(ST_MakePoint(${longitude}::float8, ${latitude}::float8), 4326)::geography AS location
    ), candidates AS MATERIALIZED (
      SELECT b.code AS "routeCode", b.route_name AS "routeName",
             b.direction_id AS "directionId", b.label AS "directionLabel", b.destination,
             b.point_id AS "pointId", b.point_name AS "pointName", b.boarding_side AS "boardingSide",
             ST_Y(b.location::geometry) AS latitude, ST_X(b.location::geometry) AS longitude,
             ST_Distance(b.location, origin.location) AS "distanceMeters"
      FROM ${rows} b CROSS JOIN origin
      -- ST_DWithin can miss an exact boundary due to floating-point error.
      -- Allow one micrometer in the index filter only, then check the reported distance.
      WHERE ST_DWithin(b.location, origin.location, ${radius}::float8 + 0.000001)
        AND (${destination}::text IS NULL OR lower(b.destination) = lower(${destination}::text))
    )
    SELECT * FROM candidates
    WHERE "distanceMeters" <= ${radius}::float8
    ORDER BY "distanceMeters", "directionId", "pointId"
  `;
}

export async function findDirection(id: string, scope: SearchScope = "public") {
  const { db, rows } = inventory(scope);
  const [row] = await db.$queryRaw<DirectionPath[]>`
    SELECT code AS "routeCode", route_name AS "routeName", direction_id AS "directionId",
           label AS "directionLabel", destination, ST_AsGeoJSON(path)::json AS geometry
    FROM ${rows} b
    WHERE direction_id = ${id}
    LIMIT 1
  `;
  if (!row) return null;
  const { geometry, directionId, ...properties } = row;
  return { type: "Feature", id: directionId, properties, geometry };
}
