# AsaSakay

A mobile-first jeepney route finder starting in Mandaue City, Cebu.
Read the [project goal](specs/GOAL.md) and [implementation plan](specs/v1-0/IMPLEMENTATION.md).

## Local development

1. Copy `.env.example` to `.env` on a fresh checkout. Set `DB_USER` and
   `DB_NAME` to simple identifiers. Reserve `asasakay_app` for the app role.
   Set `DB_PASSWORD` and `DB_APP_PASSWORD` to different URL-safe values.
   Run `openssl rand -hex 24` twice to generate them. Keep `.env` private.
2. If upgrading an existing database, keep its original owner, name, and
   password. Add `DB_APP_PASSWORD` and [back up before switching images](db/README.md#backup-and-restore).
   Databases created by the old SQL runner need a [one-time baseline](db/README.md#existing-databases).
3. Run the following from the repository root.

```sh
docker compose config --quiet
docker compose up
```

Compose starts PostgreSQL 16 with PostGIS, installs dependencies,
generates Prisma Client, and runs `prisma migrate deploy`. Once the migration service exits
successfully, open [Next.js](http://localhost:3000). The home page is
still the starter page. The app connects as `asasakay_app` through
`DATABASE_URL` at `db:5432`. Only reviewed boarding data is readable.

Source edits reload automatically. After changing the lockfile, run
`docker compose down` and `docker compose up` to reinstall dependencies.
The `pgdata` volume survives shutdown. Keep its credentials stable.

See [database operations](db/README.md) for migrations, tests, the
[JTransit inventory](db/inventory/jtransit.json), and reviewed imports.

## Nearby search API

Send WGS84 coordinates in the JSON body of `POST /api/routes/nearby`.
Keep commuter coordinates out of URLs and logs.

```json
{ "latitude": 10.33, "longitude": 123.94, "radius": 300 }
```

The optional `radius` defaults to 300 meters and must be greater than zero
and at most 2,000. An optional `destination` matches a full destination
name, ignoring case and surrounding whitespace. Omit it or send an empty
string to clear the filter.

Results are ordered by straight-line `distanceMeters`. Each entry identifies
the route, direction, destination, boarding point, and boarding side.
Returned coordinates belong to the boarding point. Use `directionId` and
`pointId` together as the selection key. A valid search returns `[]` when
there are no verified matches. Invalid input returns 400.

`GET /api/directions/<directionId>` returns a GeoJSON Feature with a
LineString in longitude, latitude order. Missing or unpublished directions
return 404. Both endpoints use `Cache-Control: no-store`.

## Running Next.js on the host

With the Compose database running, use Node.js 22.18+ and `npm ci`.
Set `DATABASE_URL` for the host process to
`postgresql://asasakay_app:<DB_APP_PASSWORD>@127.0.0.1:5432/<DB_NAME>`
with your own values. Run `npm run dev` while the containerized app is
stopped. Keep all connection strings server-side.

Run `npm run lint` and `npm run build` before submitting application changes.
