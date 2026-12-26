import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { DirectionDraft, EditorStop } from "@/lib/direction";
import { getPrisma } from "@/lib/server/db";

export class DraftConflict extends Error {}

export async function readDirection(id: string, db: Prisma.TransactionClient = getPrisma("admin")) {
  const [row] = await db.$queryRaw<DirectionDraft[]>`
    SELECT d.id, d.route_code AS code, d.xmin::text AS revision, d.label, d.destination, d.source,
           ST_AsGeoJSON(d.path, 15)::json->'coordinates' AS vertices,
           COALESCE((
             SELECT json_agg(json_build_object(
               'id', p.id, 'name', p.name, 'side', p.boarding_side,
               'point', json_build_array(ST_X(p.location::geometry), ST_Y(p.location::geometry))
             ) ORDER BY link.sequence)
             FROM route_boarding_points link JOIN boarding_points p ON p.id = link.point_id
             WHERE link.direction_id = d.id
           ), '[]') AS stops
    FROM route_directions d WHERE d.id = ${id}
  `;
  return row;
}

async function saveStop(tx: Prisma.TransactionClient, direction: string, stop: EditorStop, source: string) {
  const name = stop.name.trim();
  const side = stop.side.trim();
  const [lng, lat] = stop.point;
  if (stop.id) {
    const [existing] = await tx.$queryRaw<{ same: boolean; shared: boolean }[]>`
      SELECT p.name = ${name} AND p.boarding_side = ${side}
             AND ST_X(p.location::geometry) = ${lng} AND ST_Y(p.location::geometry) = ${lat} AS same,
             EXISTS (SELECT FROM route_boarding_points WHERE point_id = p.id
                     AND direction_id <> ${direction}) AS shared
      FROM boarding_points p JOIN route_boarding_points l ON l.point_id = p.id
      WHERE p.id = ${stop.id} AND l.direction_id = ${direction} FOR UPDATE OF p
    `;
    if (!existing) throw new DraftConflict("This boarding point does not belong to the direction.");
    if (existing.same) return stop.id;
    if (!existing.shared) {
      await tx.$executeRaw`
        UPDATE boarding_points SET name = ${name}, boarding_side = ${side},
          location = ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
          active = false, verified_on = NULL, source = ${source}
        WHERE id = ${stop.id}
      `;
      return stop.id;
    }
  }
  // Changes to a shared stop belong only to the direction being edited.
  const id = randomUUID();
  await tx.$executeRaw`
    INSERT INTO boarding_points (id, name, boarding_side, location, source)
    VALUES (${id}, ${name}, ${side}, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, ${source})
  `;
  return id;
}

export function saveDirection(draft: DirectionDraft) {
  return getPrisma("admin").$transaction(async (tx) => {
    const id = draft.id ?? randomUUID();
    const source = draft.source.trim();
    const path = JSON.stringify({ type: "LineString", coordinates: draft.vertices });
    const label = draft.label.trim();
    const destination = draft.destination.trim();
    if (draft.id) {
      // The row version changes on every save, including link-only edits and reviewed imports.
      const changed = await tx.$executeRaw`
        UPDATE route_directions SET label = ${label}, destination = ${destination},
          source = ${source}, path = ST_GeomFromGeoJSON(${path}::text), active = false, verified_on = NULL
        WHERE id = ${id} AND route_code = ${draft.code} AND xmin::text = ${draft.revision}
          AND (${draft.stops.length > 0} OR NOT EXISTS (
            SELECT FROM route_boarding_points WHERE direction_id = ${id}
          ))
      `;
      if (!changed) throw new DraftConflict("This direction changed. Reopen it to load the latest version.");
    } else {
      await tx.$executeRaw`
        INSERT INTO route_directions (id, route_code, label, destination, path, source)
        VALUES (${id}, ${draft.code}, ${label}, ${destination}, ST_GeomFromGeoJSON(${path}::text), ${source})
      `;
    }
    const links = [];
    for (const [index, stop] of draft.stops.entries()) {
      const pointId = await saveStop(tx, id, stop, source);
      links.push({ directionId: id, pointId, sequence: index + 1, source });
    }
    await tx.routeBoardingPoint.deleteMany({ where: { directionId: id } });
    await tx.routeBoardingPoint.createMany({ data: links });
    return id;
  }, { isolationLevel: "Serializable", timeout: 15000 });
}
