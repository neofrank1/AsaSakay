import "server-only";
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

// The view publishes only verified, active route/direction/point/link pairs.
export function findNearbyBoardings({ latitude, longitude, radius, destination }: NearbySearch) {
  return getPrisma().$queryRaw<NearbyBoarding[]>`
    WITH origin AS (
      SELECT ST_SetSRID(ST_MakePoint(${longitude}::float8, ${latitude}::float8), 4326)::geography AS location
    ), candidates AS MATERIALIZED (
      SELECT b.code AS "routeCode", b.route_name AS "routeName",
             b.direction_id AS "directionId", b.label AS "directionLabel", b.destination,
             b.point_id AS "pointId", b.point_name AS "pointName", b.boarding_side AS "boardingSide",
             ST_Y(b.location::geometry) AS latitude, ST_X(b.location::geometry) AS longitude,
             ST_Distance(b.location, origin.location) AS "distanceMeters"
      FROM published_boardings b CROSS JOIN origin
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

export async function findDirection(id: string) {
  const [row] = await getPrisma().$queryRaw<DirectionPath[]>`
    SELECT code AS "routeCode", route_name AS "routeName", direction_id AS "directionId",
           label AS "directionLabel", destination, ST_AsGeoJSON(path)::json AS geometry
    FROM published_boardings
    WHERE direction_id = ${id}
    LIMIT 1
  `;
  if (!row) return null;
  const { geometry, directionId, ...properties } = row;
  return { type: "Feature", id: directionId, properties, geometry };
}
