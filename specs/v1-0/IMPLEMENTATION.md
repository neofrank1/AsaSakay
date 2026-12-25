# AsaSakay implementation plan

The first release should answer **“Which jeepney can I ride from here, and
where do I board?”** in Mandaue City, Cebu. Follow [GOAL.md](../GOAL.md) for
scope and [AGENTS.md](../../AGENTS.md) for repository conventions.

Start with one verified route in both directions. Prove that a commuter can
choose the right boarding point from a phone, then expand to a small set of
verified Mandaue routes. Keep the search public and the destination optional.

## Starting point

| Already in place | Work remaining |
| --- | --- |
| Next.js 16 App Router, React 19, strict TypeScript, public route APIs and Better Auth admin controls | Check the pilot routes with commuters. |
| HeroUI v3, Tailwind CSS 4, MapLibre commuter interface, admin map editor and review forms | Check usability on phones. |
| Docker Compose, PostgreSQL 16 with PostGIS, migrations, persistent `pgdata`, app `DATABASE_URL` | Verify the pilot inventory before publication. |
| ESLint, production build, database and public and admin API tests | Run the Mandaue field checks. |

The paths, API contracts, and tools below are proposed implementation
choices. Check off each stage only when its acceptance checks pass.

## 1. Establish the database and collect route data

Start the two tasks below in parallel. Development can use isolated test
fixtures while local verification is underway.

### Database setup

- [x] Correct the fresh-checkout instructions in [README.md](../../README.md)
  and [AGENTS.md](../../AGENTS.md). Document the owner and runtime passwords in
  [.env.example](../../.env.example) and validate with `docker compose config --quiet`.
- [x] Back up any existing data. Test a pinned PostgreSQL 16 image with
  PostGIS in a separate Compose project before switching
  [docker-compose.yml](../../docker-compose.yml). Preserve the existing volume
  and document the tested restore procedure.
- [x] Reuse Prisma Client in `lib/server/db.ts` and let its PostgreSQL
  adapter manage pooling. Read `DATABASE_URL` only on the server. Use a
  restricted runtime role separate from the migration role.
- [x] Map the inventory tables and published boarding view in
  [Prisma ORM](../../prisma/schema.prisma). Test the restricted client's
  access to the view and PostGIS.
- [x] Use [Prisma Migrate](../../prisma/migrations/) through `npm run db:migrate`.
  Preserve existing installations with a baseline and enable PostGIS on
  fresh databases.

**Check** that a clean database and a restored copy both migrate successfully,
a second run has no pending migrations, and data survives a Compose restart.

Restore checks covered both a disposable PostgreSQL 16 record and the
local project's pre-migration backup. See [database operations](../../db/README.md).

### Route inventory and schema

| Table | Record |
| --- | --- |
| `routes` | Route code, display name, active status |
| `route_directions` | Route ID, direction label, destination, full path as `geometry(LineString, 4326)` |
| `boarding_points` | Public landmark or stop name, location as `geography(Point, 4326)` |
| `route_boarding_points` | Direction ID, boarding point ID, and sequence along that direction |

- [x] Add foreign keys, prevent duplicate direction and point pairs, and
  create a GiST index on boarding locations. Track active status, source,
  and verification date for routes, directions, points, and their links.
- [x] Collect public [JTransit route listings](../../db/inventory/jtransit.json)
  separately from published routes for local review.
- [ ] Verify the pilot route with local sources. Record the actual path,
  destination, and boarding side for each direction. Never infer the return
  trip by reversing a line. Keep unverified records unpublished.
- [x] Add a repeatable import for reviewed route data. Load synthetic
  fixtures only into a dedicated test database.

**Check** that importing twice creates no duplicates and that the pilot
can represent different outbound and return paths and boarding points.

## 2. Implement and test nearby search

- [x] Add `POST /api/routes/nearby` in `app/api/routes/nearby/route.ts`.
  Accept latitude, longitude, optional radius in meters (default 300),
  and an optional destination. Validate coordinates and enforce a positive
  radius up to 2,000 meters. Return 400 for invalid input and an empty list for a
  valid search with no matches.
- [x] In `lib/server/routes.ts`, use parameterized SQL. Build the search
  point in longitude, latitude order. Use
  [ST_DWithin](https://postgis.net/docs/ST_DWithin.html) on boarding
  locations. Require active, verified records across all four tables.
  Filter by the direction's destination, then sort by unrounded
  `ST_Distance` with stable ID tie-breakers.
- [x] Return one result per eligible direction and boarding point. Include
  IDs, route code and name, direction, destination, point name and coordinates,
  and straight-line distance in meters. Fetch the selected direction's
  path as GeoJSON from `GET /api/directions/[id]`. Apply the same publication
  rules to direct requests.
- [x] Keep commuter coordinates out of URLs, logs, analytics, and persistent
  storage. Set `Cache-Control: no-store` on search responses. Never persist
  individual searches through Next.js caching.

**Check** the following cases against real PostGIS with
`DB_NAME=asasakay_test npm test`. The [API tests](../../tests/routes.test.mjs)
exercise both handlers and their queries with synthetic boarding points.

| Case | Expected result |
| --- | --- |
| Boarding points at 299, 300, and 301 m | Include the first two at the default radius, nearest first. |
| Route passes the pin but has no eligible point nearby | Exclude that route. |
| Opposite directions use different stops | Match each stop to its own destination and path. |
| Inactive or unverified route, direction, point, or link | Exclude the affected option. |
| Destination omitted, selected, or cleared | Return all nearby options, the matching subset, then all again. |

## 3. Build the mobile commuter experience

- [x] Replace the starter content in `app/page.tsx` and metadata in
  `app/layout.tsx`. Keep the page shell server-rendered. Put browser
  geolocation, map interaction, and search state in client components
  under `app/components/`.
- [x] Offer **Use my location** and **Choose on map** immediately. On
  denial, timeout, or GPS failure, keep manual selection available.
  Center the initial map on Mandaue without treating its center as the
  commuter's location.
- [x] Use HeroUI for radius, destination, and result controls. Keep the
  list usable if map tiles fail. Distinguish loading, network errors,
  and no verified coverage. Offer retry, a wider radius, or a new pin
  as appropriate.
- [x] Add MapLibre GL JS and choose an OpenStreetMap-based tile provider
  with suitable usage terms and attribution. Show the origin, boarding
  point, and full selected path with labels and colors. Keep selection
  synchronized by direction and point IDs. Ignore stale responses after
  the pin or filters change.

**Check** that GPS and a manual pin at the same coordinates produce the
same options. On mobile and desktop, in light and dark modes, verify the
list and map agree after switching directions, moving the pin, and clearing
filters. Confirm the flow works without registration or a destination.

Browser checks used simulated geolocation and synthetic PostGIS data.
See [commuter map setup](../../README.md#commuter-map) for the live tile
source and fallback coverage. Real-device checks remain in Phase 5.

## 4. Add protected route maintenance

- [x] Use Better Auth with Prisma and owner-provisioned accounts. Check
  server-side permissions for the admin inventory and each request to
  `/api/admin/routes`. Keep commuter access anonymous.
- [x] Build the HeroUI dashboard to search routes, inspect directions and
  boarding sides, create drafts, edit route details and deactivate routes.
  Clear verification when route details are edited.
- [x] Add direction, path, boarding point and stop sequence editors. Preview
  each direction on the map and validate geometry before saving.
- [x] Add verification, publication and deactivation controls for directions,
  points and their associations. Require re-verification after material
  edits. Support [in-app review](../../README.md#review-and-publish) and
  retain the [reviewed import](../../db/README.md#route-review).

**Check** that anonymous and non-admin writes fail, invalid geometry is
rejected, and deactivation removes the affected result on the next search
without hiding unrelated routes that share a stop.

The admin integration tests cover access, invalid geometry, stale reviews,
independent verification and publication, and shared stop visibility.
Browser checks use synthetic records in a separate test database.

## 5. Validate the Mandaue pilot

- [x] Run `npm run lint`, `npm run build`, and the new database and API tests.
  Document the setup, migrations, test data, and verification workflow.
- [x] Set up a [commuter-only HTTPS preview](../../README.md#phone-preview)
  on a private LAN. Keep admin access and PostgreSQL on loopback. Show
  only active, verified data from the published view.
- [x] Check simulated coordinates against application and database logs.
  Disable proxy access logs. Repeat after any hosting or logging change.
- [ ] At verified locations in Mandaue, compare GPS and manual searches on
  a phone with the actual route code, travel direction, boarding side,
  and path. Test a location beyond the current coverage as well.
- [ ] Resolve discrepancies before publishing affected routes. Repeat the
  location privacy check on the final deployment.

The [21D field checklist](PILOT.md) tracks the remaining work. The draft
contains no assumed boarding locations. Automated tests used simulated
GPS and manual pins on mobile and desktop browser layouts. The private
preview returned empty results while the draft was unverified.

Release when a commuter can identify the correct jeepney and boarding
point and confirm the direction on the map. Keep expansion to other cities
and the features deferred in [GOAL.md](../GOAL.md) outside this release.

## 6A. Import editable Lugar.ph geometry

- [x] Match the 64 inventory codes exactly and [import 40 paths](../../db/README.md#lugarph-path-drafts)
  as private drafts. Preserve route order, attribution and existing edits.
- [x] Filter Lugar.ph routes in admin, preview each path and save geometry
  changes without inventing stops. Block review until a direction label,
  destination and boarding points are supplied.

The remaining 24 codes include 21D. Source lines can include full circuits
or historical service. Local verification still applies before publication.

## 6B. Investigate the remaining 24 codes in OpenStreetMap

- [x] [Check coverage](OSM-COVERAGE.md) by route code, variant and direction.
- [x] Prepare unverified admin previews for 18 connected paths across nine
  codes. Preserve incomplete geometry separately for six more codes.
- [x] Import the nine connected codes as editable drafts with unverified
  platform pins. Keep review blocked until missing details are filled in.
- [ ] Resolve missing and conflicting service details with operators and
  verify boarding locations before publishing recommendations.
