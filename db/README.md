# Database operations

Run commands from the project root. Follow the [setup guide](../README.md)
first. The Compose migration service installs the locked packages and applies
[Prisma migrations](../prisma/migrations/) before Next.js starts. For host commands use
Node.js 22.18 or later and `npm ci`. The tools read `.env` and default to
`127.0.0.1:5432`. Override `DB_HOST` or `DB_PORT` for an isolated server.

## Migrations and access

Run `npm run db:migrate` with the database running. It prepares both runtime roles,
runs `prisma migrate deploy`, and verifies their read access. Check
the deployed history with `npm run db:migrate:status`.

`DB_USER` owns the local database. Reserve its credentials for administration,
migrations, and reviewed imports. The Next.js container receives a restricted
`DATABASE_URL`. The `asasakay_app` role can read the `published_boardings`
view, which requires active, verified records at every join. The role is
shared across databases in one cluster. Changing a password in `.env`
does not rotate an existing role's password.

The second connection, `ADMIN_DATABASE_URL`, runs as `asasakay_admin`.
It can read identities, manage sessions, inspect inventory, edit route
metadata, save direction drafts and review publication status across all
four inventory tables. Only the owner provisions accounts and grants administrator access.

## Neon

Keep Docker's `.env` unchanged. Store the following settings in a private file
outside the checkout, for example `~/.config/asasakay/neon.env` with mode `600`.
Use the Neon **direct** owner connection string with pooling disabled. Generate
each runtime password separately with `openssl rand -hex 24`.

```dotenv
DIRECT_URL=postgresql://OWNER:PASSWORD@ENDPOINT.REGION.aws.neon.tech/neondb?sslmode=require
DB_APP_PASSWORD=
DB_ADMIN_PASSWORD=
```

Run from a trusted shell. The wrapper validates the direct URL, requires TLS,
and supplies the selected database settings only to the requested command.

```sh
neon_file="$HOME/.config/asasakay/neon.env"
npm run db:neon -- "$neon_file" db:migrate
npm run db:neon -- "$neon_file" db:migrate:status
npm run db:neon -- "$neon_file" db:drafts
```

The migration prepares the two restricted roles, enables PostGIS, applies the
schema and checks both logins. Let it create the roles. Keep the same passwords
on subsequent runs. The optional draft import creates missing catalog entries
before filling empty directions from Lugar.ph and OSM. It leaves them unpublished.
For a new administrator, pipe a password as below and use
`npm run db:neon -- "$neon_file" admin:create ops@example.com "Route Manager"`.

In Vercel use the same branch and database with Neon's **pooled** hostname
and `sslmode=verify-full`. Set `DATABASE_URL` for `asasakay_app` and
`ADMIN_DATABASE_URL` for `asasakay_admin` with their respective passwords.
Keep the owner URL out of the app and use separate credentials for previews.

## Administrator accounts

Use Node.js 22.18+ and `npm ci` on the host. Start Compose and wait for
migrations. In Bash, replace the example identity and choose a password
of 12–128 characters. The command reads it from standard input.

```bash
read -rs -p 'New admin password: ' admin_password
printf '\n'
printf '%s' "$admin_password" | npm run admin:create -- ops@example.com "Route Manager"
unset admin_password
```

The owner CLI creates a new Better Auth account and grants access in one
transaction. It rejects existing email addresses. Never put the password
in command arguments or commit it. To revoke a grant, run the following
as the owner in the intended database, substituting the exact email.

```sql
BEGIN;
UPDATE auth_users SET is_admin = false WHERE email = 'ops@example.com';
DELETE FROM auth_sessions WHERE user_id IN
  (SELECT id FROM auth_users WHERE email = 'ops@example.com');
COMMIT;
```

## Creating a migration

1. Edit [schema.prisma](../prisma/schema.prisma) on the host. Run
   `npm run db:migrate:dev -- --name add_route_field --create-only`
   with a descriptive name. Use a development database only. Prisma
   normally creates a temporary shadow database. If you set
   `SHADOW_DATABASE_URL`, use a separate disposable database.
2. Review the generated `prisma/migrations/<timestamp>_<name>/migration.sql`.
   Preserve the exact PostGIS geometry types and SRIDs, check constraints,
   view definition, and grants when changing affected objects. These
   details need custom SQL. Never edit an already applied migration.
3. Run `npm run db:migrate`, then `npm run db:generate`. Commit the migration
   and schema together. Use `prisma migrate deploy` through the npm script
   in Compose. Avoid `db push`, which bypasses migration history.

### Existing databases

Skip this step for new databases and installations that already have a
Prisma baseline. For a database created by the previous runner, start only
`db`, make a backup, and run `npm ci` on the host. Confirm that the legacy
`schema_migrations` table has just one row, `001_route_inventory.sql`, with
the same SHA-256 checksum as the [baseline](../prisma/migrations/0001_route_inventory/migration.sql).
Confirm the PostGIS extension, view and grants are present before marking
the migration applied. Stop if the history or schema differs.

```sh
npx prisma migrate resolve --applied 0001_route_inventory
npm run db:migrate
npm run db:migrate:status
```

Prisma tracks changes in `_prisma_migrations`. The old `schema_migrations`
table remains as an archive. The CLI configuration excludes it from schema
changes using Prisma's experimental external tables support.

## Prisma ORM

Use `getPrisma()` for public queries. Reserve `getPrisma("admin")` for
Better Auth and authorized admin work. Each role has a separate connection
pool. The server reuses both Prisma clients across development reloads.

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
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup"
docker compose exec -T db pg_restore --list < "$backup"
```

Keep the original volume. For a rehearsal, stop the old project with
`docker compose down` to free its ports. Start only the new database in a
**fresh** Compose project with a different volume. Restore into an empty
database before running migrations.

```sh
restore="asasakay-restore-$(date +%s)"
docker compose -p "$restore" up -d --wait db
npm run db:role
docker compose -p "$restore" exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --exit-on-error' < "$backup"
# For a legacy dump, complete the baseline procedure above before continuing.
npm run db:migrate
npm run db:migrate:status
docker compose -p "$restore" restart db
docker compose -p "$restore" up -d --wait db
docker compose -p "$restore" exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT migration_name, finished_at FROM _prisma_migrations"'
```

Compare known records and counts against the original. Prisma should report
that the schema is up to date. Keep grants in the backup so the restricted
role can read the view after restoration. Stop the
rehearsal with `docker compose -p "$restore" down`. Avoid `down -v` on any
project whose data you want to keep.

## Lugar.ph path drafts

After importing the route catalog in admin, run `npm run db:lugar` on the
host. It uses the admin database role and the [saved GeoJSON](inventory/lugar-cebu.geojson).
The transaction only seeds existing inactive, unverified routes without
directions. Repeating the command preserves edits. No landmarks become
boarding points. See [map editing](../README.md#edit-lugarph-paths).

The December 25, 2026 snapshot matches 40 codes, including 27 OpenStreetMap
paths and 13 archived DOTC paths. Code matches do not establish current
service. Each source line stays in travel order, including any return leg.
The importer removes only consecutive identical coordinates.

To prepare a replacement snapshot, download the
[Lugar.ph Cebu file](https://github.com/lugarph/lugar-ph-routes/blob/main/cebu_jeepney_network.geojson)
and run `npm run db:lugar -- --prepare /path/to/cebu_jeepney_network.geojson`.
This updates the file only. Review its diff before importing.
The snapshot records the upstream SHA-256 and source links. Geometry from
[Lugar.ph](https://github.com/lugarph/lugar-ph-routes), ©
[OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and
the DOTC Cebu archive, is distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

## OpenStreetMap drafts

Run `npm run db:osm` after importing the route catalog. The admin role
loads only [connected paths](inventory/osm-preview.geojson) into empty,
inactive and unverified routes. Existing directions are skipped by code.
All variants, candidate platforms and ordered links are saved in one
transaction. A conflicting existing platform ID aborts the transaction
to protect local edits. No migration or live data download is required.

The snapshot adds 18 directions for nine codes, with 339 links to 185
platforms shared by OSM node ID. All remain unpublished. See the
[editor instructions](../README.md#edit-openstreetmap-drafts) and
[coverage report](../specs/v1-0/OSM-COVERAGE.md) for verification gaps.

## OpenStreetMap coverage check

See [Phase 6B](../specs/v1-0/OSM-COVERAGE.md) for the 24-code audit,
admin preview file and separate incomplete streets. To refresh, run from
the repository root with Node.js 22.18 or newer.

```sh
curl --fail --show-error --silent --compressed --max-time 120 \
  --data-urlencode 'data@db/inventory/cebu-routes.overpassql' \
  https://overpass-api.de/api/interpreter -o /tmp/asasakay-cebu-osm.json
node db/inventory/inspect-osm.mjs /tmp/asasakay-cebu-osm.json
```

The query targets the Phase 6B code list. Reconcile its filter if the
inventory changes. The offline script replaces the two OSM GeoJSON files
in `db/inventory/` without writing to PostGIS. Review changes in paths, roles
and counts before updating the report and tests. Preserve attribution to
[OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

## Route review

The [catalog](inventory/catalog.mjs) derives route codes, names and
available stop lists from Lugar.ph and OpenStreetMap. Use the
[dashboard import](../README.md#import-route-drafts) for missing codes
or [preview a route file](../README.md#preview-a-route-file) for existing
inventory records. Neither publishes data.

Keep [21D](../specs/v1-0/PILOT.md) separate from the directory. Its two
OpenStreetMap variants have incomplete geometry. Confirm the route code,
signboard, actual path and boarding locations on each side locally.
Never connect stop names or infer a return trip by reversing a line.

Use the [admin review workflow](../README.md#review-and-publish) to verify
and publish records in place. The admin API checks the database date,
rejects stale reviews and applies each confirmation in one transaction.
Public search and direction paths read the same `published_boardings` view.

For an owner-managed import, use the [fixture](tests/synthetic.json) as a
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
DB_NAME=asasakay_test npm test
```

Both the test runner and the synthetic importer enforce the test database
name. `npm test` runs the database suite first, then calls both Next.js
public handlers with the restricted app role against that same test database.
It also provisions a temporary account and tests Better Auth sessions,
revocation, role separation and route changes.
Use `DB_NAME=asasakay_test npm run test:db` for migrations, imports,
permissions, and rollback checks alone.
