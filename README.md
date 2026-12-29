# AsaSakay

A mobile-first jeepney route finder starting in Mandaue City, Cebu.
Read the [project goal](specs/GOAL.md) and [implementation plan](specs/v1-0/IMPLEMENTATION.md).

## Local development

1. Copy `.env.example` to `.env` on a fresh checkout. Set `DB_USER` and
   `DB_NAME` to simple identifiers. Reserve `asasakay_app` and `asasakay_admin`
   for the runtime roles. Run `openssl rand -hex 24` separately for
   `DB_PASSWORD`, `DB_APP_PASSWORD` and `DB_ADMIN_PASSWORD`. Generate a separate
   `BETTER_AUTH_SECRET` with `openssl rand -hex 32`. Keep `.env` private.
2. If upgrading an existing database, keep its original owner, name, and
   password. Add missing keys from `.env.example` and [back up before switching images](db/README.md#backup-and-restore).
   Databases created by the old SQL runner need a [one-time baseline](db/README.md#existing-databases).
3. Run the following from the repository root.

```sh
docker compose config --quiet
docker compose up
```

Compose starts PostgreSQL 16 with PostGIS, installs dependencies,
generates Prisma Client, and runs `prisma migrate deploy`. Once the migration service exits
successfully, open [AsaSakay](http://localhost:3000). Public queries use
`asasakay_app` to read reviewed boarding data. Admin requests use a separate
`asasakay_admin` connection.

Source edits reload automatically. After changing dependencies, run
`docker compose down` and `docker compose up`. The migration service runs
`npm ci` on a new volume or when the package files, Node runtime or npm
version change. It caches npm packages and Prisma engines between starts.
To force a clean install, stop the app and remove the install marker with
`docker compose run --rm --no-deps migrate rm -f node_modules/.compose-install`,
then run `docker compose up`. Keep the `pgdata` volume and its credentials
intact.

See [database operations](db/README.md) for migrations, tests, the
[route catalog](db/inventory/catalog.mjs), and reviewed imports.

## Phone preview

Use a trusted private network. Start the normal Compose stack first, then
run these commands on the host with Node.js 22.18+, OpenSSL and curl.
Replace the example address with this computer’s private LAN IPv4 address.

```sh
npm run db:pilot
npm run build
npm run preview -- 192.168.1.20
npm run preview:check
```

- `db:pilot` adds an inactive 21D draft only if missing. It does not
  overwrite existing work or turn intersection names into stops. See the
  [field worksheet and acceptance log](specs/v1-0/PILOT.md).
- The optional [preview stack](preview/compose.yml) serves the production
  build on HTTPS port 3443. With no IP argument it uses loopback. The
  commuter process receives only the public database connection. The
  proxy allows the finder, route directory, static assets and public route endpoints.
  Keep both the admin app and PostgreSQL bound to loopback.
- The startup script prints the preview URL and certificate fingerprint.
  Transfer **only** `~/.local/state/asasakay/preview/phone.crt` directly
  to the test phone. Check the fingerprint before trusting the temporary
  certificate. Keep `server.key` private. No trust settings are changed
  automatically. The signing key is discarded after certificate creation.
  See [Apple’s certificate instructions](https://support.apple.com/en-us/102390)
  or your device administrator’s instructions for a test phone.
- Open the printed URL from the same network. Confirm there is no TLS
  warning and allow [location access](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition)
  when prompted. The preview shares the local published inventory. Empty
  results are expected before verification. Never use the test database.
- `preview:check` tests TLS, access restrictions, public queries and
  whether a simulated location appears in recent preview or database
  logs. Proxy access logging is off. External map requests can still
  reveal which area is in view.
- Run `npm run preview:stop` before rebuilding or ending a session.
  Remove the temporary trust certificate from the phone when finished.
  Restart the preview and transfer the new certificate if the address
  changes or the seven-day certificate expires.

## Public route directory

Open [Routes](http://localhost:3000/routes) without signing in. Search by
code, name or stop. The directory uses 40 Lugar.ph paths and nine
OpenStreetMap route codes. It labels all listings unverified and shows
mapped stops only where available. Private admin edits stay out of it.

## Route administration

[Create an administrator](db/README.md#administrator-accounts) before signing
in at [the dashboard](http://localhost:3000/admin). Set `BETTER_AUTH_URL`
to the exact browser origin, including the port. Use HTTPS outside local
development. Public registration is disabled. Commuters need no account.

Search the inventory by code, name or destination. Expand a route to inspect
directions and boarding sides. New routes start as drafts. Saving edited
details removes the route from public search and clears its verification.
Deactivation hides the route while retaining its history. Use **Review** on a saved direction or the
[reviewed import process](db/README.md#route-review) to publish verified data.

### Import route drafts

Choose **Import routes** in the admin dashboard. The [catalog](db/inventory/catalog.mjs)
reads the two saved GeoJSON collections. The import creates missing
inactive route records and preserves existing edits. Load the geometry
with `npm run db:lugar` and `npm run db:osm` after importing the codes.
See [database operations](db/README.md#lugarph-path-drafts).

### Edit Lugar.ph paths

In [admin](http://localhost:3000/admin), select **Lugar.ph**, expand a code
such as **01C**, and choose **Edit map**. Zoom in under **Draw path** to
edit individual points. These drafts support **Save draft** before any
boarding points have been recorded.

A line may cover an entire circuit. Check the streets and direction against
local evidence. Keep the relevant trip, change the source label to a direction
label, set the signboard destination and add confirmed stops with boarding
sides. Review the return trip independently. See the
[Lugar.ph import instructions](db/README.md#lugarph-path-drafts) for coverage and sources.

### Edit OpenStreetMap drafts

In [admin](http://localhost:3000/admin), select **OpenStreetMap**, expand
**20A** and choose **Edit map** for the trip toward Pacific Mall or Ayala
Center. Use **Draw path** to adjust the line or **Add stops** to move pins.
**Save draft** keeps incomplete work private. Replace the OSM label, confirm
the signboard destination and enter a verified street side for every
boarding point before review. See [import instructions](db/README.md#openstreetmap-drafts).

### Preview a route file

After importing the route codes, open **Import routes** and choose a
GeoJSON file (up to 32 MB). Use a `FeatureCollection` with WGS84 coordinates
in `[longitude, latitude]` order. A file can contain multiple routes.

- Set `properties.code` and `properties.label` on every feature, for example
  `21D` and `Outbound`. Use a distinct label for each trip.
- Include one `LineString` per trip with `destination` and `source` properties.
  Add `Point` features in travel order with `name` and `side` properties.
- Select a direction in the preview, correct missing details and **Save draft**.
  You can preview partial data. Saving requires a path and at least one
  named boarding point with a side. Reloading clears unsaved previews.
  Existing directions are protected. Use **Edit map** to change one.

File imports never apply verification or publication flags.

### Edit a direction

1. Expand a route and choose **Add direction** or **Edit map**. Enter the
   direction label, destination and source. Record each trip independently.
2. Use **Draw path** to tap points in travel order. Drag points to move them.
   Select a point to remove it or insert another immediately after it.
3. Use **Add stops** to place numbered boarding points. Enter each name
   and boarding side. Drag pins to move them and use the arrows to reorder.
4. Check **Preview**, then **Save draft**. Saving withdraws this direction
   from public results until reviewed. Editing a shared stop preserves the
   original on other directions. Reload a stale direction before editing again.

Map editing requires WebGL. The local overview has limited detail, so
confirm street positions with a reliable source before publication.

### Test the homepage without signing in

Use a separate `asasakay_demo` database for the [local homepage](http://localhost:3000/).
Leave `DB_NAME` in `.env` unchanged. With Compose running, prepare the
test copy once from the repository root.

```sh
docker compose exec -T db sh -c 'createdb -U "$POSTGRES_USER" -T template0 asasakay_demo'
DB_NAME=asasakay_demo npm run db:migrate
DB_NAME=asasakay_demo npm run db:demo
```

The seed copies only trips with stops from the saved OpenStreetMap file.
It refuses a nonempty inventory. The isolated copy uses active flags and
a synthetic date of 2000-01-01 to exercise the normal publication view.
These records provide no evidence of service or boarding permission.

Run `LOCAL_ROUTE_DEMO=true docker compose up -d --no-deps app` to enable
the demo. Open the homepage, check for the unverified-data banner and
choose **Use Guizo test pin** or **Choose on map**. Select a result to
see the path. The admin inventory stays on its original database.

Run `docker compose up -d --no-deps app` without the flag to return to
regular results. Production builds and the phone preview ignore the flag.

### Test draft recommendations locally

Start the development app with Docker Compose or `npm run dev`. Sign in at
[admin](http://localhost:3000/admin) and select
[Test recommendations](http://localhost:3000/admin/preview). Choose **Use
Guizo test pin** to try the default 300 m search, or **Choose on map** to
drop your own pin. Select a result to see the boarding point and direction
path. Change the radius or destination to narrow the results.

This private view includes unverified stops. A direction needs a saved
boarding point inside the radius. A nearby path alone will not match.
Verified but inactive records stay hidden. Leaving the preview returns
you to the usual rules. No verification or publication status changes.

Use the same localhost or loopback origin as `BETTER_AUTH_URL`. Both the
page and its API require a local development server and an admin session.
The public finder, production build and HTTPS phone preview keep their
verified-only search.

### Review and publish

1. Choose **Review** next to a direction. Check its path, destination, stop
   order and boarding sides against a local source. Review the return trip
   independently.
2. Choose **Verify drafts** if the same evidence covers every draft on this
   trip. Otherwise verify records individually. Enter the source and date
   of the check. Verification alone leaves the records inactive.
3. Use **Publish all stops** to activate the route, this direction, its
   boarding points and assignments. This also reactivates previously paused
   records. Use individual controls to keep selected stops hidden.
4. Check the public stop count and search near each boarding point.
   Each result requires all four records to be active and verified.

Deactivate an **assignment** to hide a stop on one direction. Deactivating a
**point** affects all directions using it. Route status applies to all its
directions. Deactivation preserves verification. Saving edited details
clears verification for the changed records. If another admin edits the
inventory during review, reopen it and check the new data before continuing.

## Commuter map

Use GPS on localhost or HTTPS, or choose a starting point on the map.
The initial Mandaue view does not trigger a search. Each verified route appears
once with the closest matching stop. Expand **Other boarding options**
for more stops or the opposite direction. The destination filter applies
before grouping. Select an option to see its exact direction path.

For both GPS and map pins, the browser also checks the public route
catalog within the selected radius. **Unverified suggestions** appear
separately and exclude routes already listed as verified. A path-only
match shows the distance to the route line. It does not confirm a stop.

Choose **Add destination** after setting a start. Search mapped stop
names or use **Pin destination on map**. The radius applies at both ends.
The finder checks a single path in recorded travel order and highlights
the matching segment. It does not plan transfers or confirm drop-off
points. Clear the destination to return to nearby results.

On Vercel, the root layout loads Web Analytics and Speed Insights.
Destination coordinates and search text stay in browser state and are
excluded from the page URL and analytics events.

MapLibre GL JS loads the [OpenFreeMap Liberty style](https://openfreemap.org/quick_start/)
directly in the browser. No API key is required. Map requests reveal the
viewed area to the tile provider. Precise starting coordinates go to the
nearby endpoint in a POST body and stay out of persistent app storage.

If tiles fail, `public/mandaue.webp` provides a lower-detail local overview.
Without WebGL the overview supports manual taps, but route lines require WebGL.
The overview was rendered from the December 20, 2026 OpenFreeMap tiles
at zoom 12, columns 3457–3458 and rows 1929–1930. Retain map attribution
for [OpenFreeMap](https://openfreemap.org/), [OpenMapTiles](https://openmaptiles.org/),
and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).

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
Set both URLs in the host environment using your actual credentials.
Compose supplies its own URLs. Run `npm run dev` while the containerized
app is stopped. Keep all connection strings server-side.

```dotenv
DATABASE_URL=postgresql://asasakay_app:<DB_APP_PASSWORD>@127.0.0.1:5432/<DB_NAME>
ADMIN_DATABASE_URL=postgresql://asasakay_admin:<DB_ADMIN_PASSWORD>@127.0.0.1:5432/<DB_NAME>
```

Run `npm run lint` and `npm run build` before submitting application changes.
