import { readFile } from "node:fs/promises";
import { transaction } from "./connection.mjs";

function text(value, field) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Missing ${field}`);
  return value.trim();
}

function coordinate(pair) {
  if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isFinite) ||
      Math.abs(pair[0]) > 180 || Math.abs(pair[1]) > 90) {
    throw new Error("Expected [longitude, latitude] within WGS84 bounds");
  }
  return pair;
}

async function importRoute(client, route) {
  const [db] = await client.$queryRaw`SELECT current_database()::text AS name, CURRENT_DATE::text AS today`;
  if (route.kind === "synthetic") {
    if (db.name !== "asasakay_test") throw new Error("Synthetic data requires asasakay_test");
  } else if (route.kind !== "reviewed") {
    throw new Error("Expected a reviewed route");
  }

  const code = text(route.code, "route code");
  const source = text(route.source, "verification source");
  const date = text(route.verifiedOn, "verification date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > db.today) {
    throw new Error("Use a verification date through today (YYYY-MM-DD)");
  }
  if (!Array.isArray(route.directions) || route.directions.length < 2) {
    throw new Error("Supply independently reviewed directions for both trips");
  }
  const verifiedOn = new Date(date);
  if (!Number.isFinite(verifiedOn.getTime()) || verifiedOn.toISOString().slice(0, 10) !== date) {
    throw new Error("Invalid verification date");
  }
  const review = { active: true, source, verifiedOn };
  const data = { name: text(route.name, "route name"), ...review };
  await client.route.upsert({ where: { code }, create: { code, ...data }, update: data });

  // A file is the complete inventory for one route. Retire omitted directions.
  await client.routeDirection.updateMany({ where: { routeCode: code }, data: { active: false } });
  const ids = new Set();
  for (const direction of route.directions) {
    const id = text(direction.id, "direction ID");
    if (ids.has(id)) throw new Error("Duplicate direction ID");
    ids.add(id);
    if (direction.path?.type !== "LineString" || !Array.isArray(direction.path.coordinates) ||
        direction.path.coordinates.length < 2) throw new Error("Expected a GeoJSON LineString");
    const path = { type: "LineString", coordinates: direction.path.coordinates.map(coordinate) };
    const label = text(direction.label, "label");
    const destination = text(direction.destination, "destination");
    const result = await client.$executeRaw`
      INSERT INTO route_directions (id, route_code, label, destination, path, active, source, verified_on)
      VALUES (${id}, ${code}, ${label}, ${destination}, ST_GeomFromGeoJSON(${JSON.stringify(path)}::text),
              true, ${source}, ${date}::date)
      ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label, destination = EXCLUDED.destination,
        path = EXCLUDED.path, active = true, source = EXCLUDED.source, verified_on = EXCLUDED.verified_on
      WHERE route_directions.route_code = EXCLUDED.route_code
    `;
    if (!result) throw new Error(`Direction ${id} belongs to another route`);

    if (!Array.isArray(direction.points) || !direction.points.length) {
      throw new Error(`No boarding points for ${id}`);
    }
    await client.routeBoardingPoint.deleteMany({ where: { directionId: id } });
    const links = [];
    for (const [index, point] of direction.points.entries()) {
      const pointId = text(point.id, "point ID");
      const name = text(point.name, "point name");
      const side = text(point.side, "boarding side");
      const [lng, lat] = coordinate(point.coordinates);
      // An existing boarding point may also serve other routes.
      const saved = await client.$executeRaw`
        INSERT INTO boarding_points (id, name, boarding_side, location, active, source, verified_on)
        VALUES (${pointId}, ${name}, ${side}, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography,
                true, ${source}, ${date}::date)
        ON CONFLICT (id) DO UPDATE SET source = EXCLUDED.source, verified_on = EXCLUDED.verified_on, active = true
        WHERE (boarding_points.active OR boarding_points.verified_on IS NULL)
          AND boarding_points.name = EXCLUDED.name
          AND boarding_points.boarding_side = EXCLUDED.boarding_side
          AND ST_Equals(boarding_points.location::geometry, EXCLUDED.location::geometry)
      `;
      if (!saved) throw new Error(`Conflicting or inactive boarding point: ${pointId}`);
      links.push({ directionId: id, pointId, sequence: index + 1, ...review });
    }
    await client.routeBoardingPoint.createMany({ data: links });
  }
}

if (!process.argv[2]) throw new Error("Usage: npm run db:import -- path/to/route.json");
const route = JSON.parse(await readFile(process.argv[2], "utf8"));
await transaction((client) => importRoute(client, route));
console.log(`Imported ${route.code} (${route.directions.length} directions).`);
