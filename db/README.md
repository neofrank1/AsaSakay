# Database operations

Run commands from the project root. Follow the [setup guide](../README.md)
first. The Compose migration service installs the locked packages and applies
[SQL migrations](migrations/) before Next.js starts. For host commands use
Node.js 22.18 or later and `npm ci`. The tools read `.env` and default to
`127.0.0.1:5432`. Override `DB_HOST` or `DB_PORT` for an isolated server.

## Migrations and access

Run `npm run db:migrate` with the database running. Add migrations in ascending
order, for example `002_add_column.sql`. Applied files are checksummed. Add
a new migration to change the schema. A failed batch rolls back together.

`DB_USER` owns the local database. Reserve its credentials for administration,
migrations, and reviewed imports. The Next.js container receives a restricted
`DATABASE_URL`. The `asasakay_app` role can read the `published_boardings`
view, which requires active, verified records at every join. The role is
shared across databases in one cluster. Changing a password in `.env`
does not rotate an existing role's password.

## Prisma ORM

Use `getPrisma()` for all application queries. The PostgreSQL adapter
manages the connection pool, and the server reuses one Prisma Client
across development reloads. CLI tools create separate Prisma clients
for the database owner and the restricted app role.

```ts
import { getPrisma } from "@/lib/server/db";

const boardings = await getPrisma().publishedBoarding.findMany({
  where: { directionId },
  orderBy: { sequence: "asc" },
});
```

The [Prisma schema](../prisma/schema.prisma) maps the inventory tables
and the read-only view. Only the view is available to the app role.
Use Prisma's tagged `$queryRaw` and `$executeRaw` for PostGIS operations.
Convert spatial results to ordinary values such as `ST_AsGeoJSON(path)::json`.

Keep schema changes in `db/migrations/`. Do not run `prisma db push` or
Prisma Migrate against this database. Update the Prisma schema alongside
the SQL, run `npx prisma validate`, then `npm run db:generate` on the host.
Compose regenerates the container client during startup. After schema
edits, run `docker compose run --rm --no-deps migrate npm run db:generate`
to refresh it with the current dependencies.

The migration image includes OpenSSL. Compose stores the Prisma CLI engine
in the `prisma_cache` volume. On a clean machine, allow access to
`binaries.prisma.sh` during initial generation.

## Backup and restore

Before replacing an existing PostgreSQL 16 container, pause writes and run
the following with the original database running. Save dumps outside the
source tree and check that the archive is readable.

```sh
umask 077
backup="$HOME/asasakay-$(date +%Y%m%d-%H%M%S).dump"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-acl' > "$backup"
docker compose exec -T db pg_restore --list < "$backup"
```

Keep the original volume. For a rehearsal, stop the old project with
`docker compose down` to free its ports. Start only the new database in a
**fresh** Compose project with a different volume. Restore into an empty
database before running migrations.

```sh
restore="asasakay-restore-$(date +%s)"
docker compose -p "$restore" up -d --wait db
docker compose -p "$restore" exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl --exit-on-error' < "$backup"
npm run db:migrate
npm run db:migrate
docker compose -p "$restore" restart db
docker compose -p "$restore" up -d --wait db
docker compose -p "$restore" exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT * FROM schema_migrations"'
```

Compare known records and counts against the original. The second migration
run should report no pending migrations. This procedure was tested with a
pre-migration PostgreSQL 16 dump. For an already migrated database, also
restore the runtime role and its grants before opening the app. Stop the
rehearsal with `docker compose -p "$restore" down`. Avoid `down -v` on any
project whose data you want to keep.

## Route review

[The JTransit inventory](inventory/jtransit.json) is a research snapshot
of the [public jeepney directory](https://www.jtransit.app/routes).
Refresh it with `node db/inventory/collect.mjs`. The collector reads
public route pages sequentially and validates stop counts. An empty
directions list means the page exposed no ordered stop list. Keep the
snapshot outside public search results.

Route data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
via JTransit. The inventory is available under the
[Open Database License](https://opendatacommons.org/licenses/odbl/1-0/).
Keep attribution with redistributed data.

The December 19, 2026 snapshot contains 64 jeepney codes. Of these, 62
have separate outbound and inbound lists totaling 5,393 stop entries.
[22I](https://www.jtransit.app/routes/22I) and [23](https://www.jtransit.app/routes/23)
had no ordered lists in the public HTML. Repeated stops are counted once
per occurrence, so this total does not measure unique boarding locations.

Use [21D](https://www.jtransit.app/routes/21D) as a Mandaue candidate.
Check the outbound and inbound lists separately. Confirm the route code,
signboard destination, actual path, and legal boarding locations on each
side with a local source. An intersection name alone cannot establish where
a passenger can board. Do not manufacture paths by connecting stop names
or reversing a line.

To publish a verified route, use the [fixture](tests/synthetic.json) as a
format reference only. Prepare a **complete** JSON file for one route.

- Use `kind: "reviewed"`, a stable `code`, a display `name`, a nonempty
  `source` identifying the evidence, and `verifiedOn` in YYYY-MM-DD format.
  These attestations apply to every record in the file.
- Supply at least two directions with stable globally unique IDs, labels,
  destinations, independent GeoJSON LineStrings and ordered `points`.
  Coordinates are WGS84 pairs in longitude, latitude order.
- Give each point a stable ID, landmark name, boarding side and coordinates.
  Reuse an ID only for an identical active point. Check changes to shared
  points separately.

Run `npm run db:import -- path/to/reviewed.json` as the owner. This publishes
the reviewed snapshot, replaces the included directions' point sequences,
and deactivates omitted directions for that route. Errors roll back the
whole import. Repeating the same file must leave the same results.

## Integration tests

With Compose running, create the dedicated test database once, then run
the tests from the host. Leave the application's `DB_NAME` unchanged in `.env`.

```sh
docker compose exec -T db sh -c 'createdb -U "$POSTGRES_USER" -T template0 asasakay_test'
DB_NAME=asasakay_test npm run test:db
```

Both the test runner and the synthetic importer enforce the test database
name. The tests repeat migrations and imports, verify distinct trips and
permissions, exercise the publication rules, and check rollback.
