# AsaSakay

**Which jeepney can I ride from here, and where do I board?**

AsaSakay is a mobile-first jeepney route finder. A commuter should be able
to answer that question without creating an account, knowing a route code,
or entering a destination.

Start in **Mandaue City, Cebu**. Expand to Lapu-Lapu City and Cebu City
once local route and boarding data are reliable.

## Commuter experience

1. Show the commuter's current location with permission. Offer a manual
   map pin if they decline, GPS fails, or they want to start elsewhere.
2. Search for verified boarding points within **300 meters** by default.
   Let the commuter adjust the radius.
3. List nearby options by distance. Show the route code, name, direction,
   destination, boarding point, and straight-line distance in meters.
4. Let the commuter optionally filter by destination. Selecting a route
   highlights its full path in the chosen direction, the boarding point,
   and the commuter's location on an interactive map. Pair colors with
   route labels so the map is readable without relying on color alone.
5. If no verified matches are available, explain the coverage limit and
   offer to widen the search or move the pin.

## Technology and implementation status

The commuter interface, nearby search, direction paths, and import tools
are in place. Administrators can edit routes and boarding points, verify local
evidence, publish records and deactivate service. The [21D pilot](v1-0/PILOT.md)
has an unpublished draft and a private HTTPS preview. Field verification
and real-device checks remain open.

| Area | In the repository | Planned for the MVP |
| --- | --- | --- |
| Application | Next.js 16 App Router, React 19, strict TypeScript, public search and protected route maintenance with Better Auth | Pilot validation |
| Interface | HeroUI v3 and Tailwind CSS 4, mobile route finder, admin map editor and review forms | Real-device checks |
| Data | PostgreSQL 16, PostGIS, Prisma ORM 7, Prisma Migrate, and spatial indexing in Docker Compose | Verified Mandaue routes |
| Location and maps | Browser geolocation, manual pins, MapLibre GL JS, OpenStreetMap, and GeoJSON paths | Field checks in Mandaue |

Keep the frontend and server logic in the existing Next.js project.
Follow [AGENTS.md](../AGENTS.md) for repository conventions and
[README.md](../README.md) for local setup.

## Route matching and data quality

- Store service details in `routes`. Use `route_directions` for each
  destination and path because the return trip may follow different roads.
- Link `boarding_points` to specific directions through
  `route_boarding_points`. A route qualifies only when an active, verified
  boarding point for that direction falls within the search radius.
  A jeepney passing nearby does not guarantee that passengers can board.
- Verify route codes, paths, directions, and boarding locations with local
  sources before publishing. Keep sample data separate from public results.
- Use location only for the requested search. Avoid retaining precise
  commuter coordinates in the database or logs by default.

## MVP milestones and acceptance checks

- [ ] **Prepare the data.** Enable PostGIS in local development, create
  the schema, and load a small set of verified Mandaue City routes.
- [x] **Implement nearby search.** Check points inside, exactly on, and
  outside the radius. Exclude inactive routes and verify that opposite
  directions return their own boarding points.
- [x] **Build the mobile experience.** Test GPS and manual selection,
  destination filtering, empty results, and agreement between the list
  and the map on mobile and desktop in light and dark modes.
- [x] **Support route maintenance.** Let authorized administrators manage
  routes, directions, and boarding points. Verify that public users cannot
  modify data and that deactivated entries disappear from results.

The MVP is ready when a commuter at a verified test location can identify
the correct jeepney, direction, and boarding point using either GPS or a
manual pin, and confirm the route on the map.

## Outside the MVP

Defer fare calculations, payments, live vehicle tracking, commuter
accounts, multi-transfer planning, and AI recommendations.
