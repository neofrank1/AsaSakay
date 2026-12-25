# Phase 6B · Metro Cebu route coverage

The December 25, 2026 [OpenStreetMap](https://www.openstreetmap.org/copyright)
snapshot covers the 24 inventory codes missing from the Lugar.ph import.
Nine codes have connected paths, six have only street segments for review,
and nine have no matching reference in the search area. The audit is
offline. The [draft import](../../db/README.md#openstreetmap-drafts)
stores the nine connected codes in PostGIS and leaves nearby search unchanged.

## Preview in admin

For saved drafts, open [admin](http://localhost:3000/admin), select
**OpenStreetMap**, expand a code and choose **Edit map**. To inspect the
original file separately, open **Import JTransit**, then
**Preview GeoJSON for existing routes**. Choose
[osm-preview.geojson](../../db/inventory/osm-preview.geojson) and select a
direction. Start with **20A** for the Mandaue pilot. Each row below links
to the source relation. Labels use the OSM relation ID so variants stay
separate even when they share an origin.

| Code | OSM relation and listed trip | Platform entries |
| --- | --- | ---: |
| 04B | [21251271](https://www.openstreetmap.org/relation/21251271) Carbon Market → Lahug | 24 |
| 04B | [21251272](https://www.openstreetmap.org/relation/21251272) Campo Lahug → Carbon Market | 23 |
| 04H | [21256982](https://www.openstreetmap.org/relation/21256982) Plaza Housing → Carbon Market | 30 |
| 04M | [20587180](https://www.openstreetmap.org/relation/20587180) Direction unspecified | 4 |
| 04M | [20587181](https://www.openstreetmap.org/relation/20587181) Ayala Center → Lahug | 6 |
| 20A | [3207109](https://www.openstreetmap.org/relation/3207109) Ayala Center → Pacific Mall | 18 |
| 20A | [3207166](https://www.openstreetmap.org/relation/3207166) Pacific Mall → Ayala Center | 29 |
| 21A | [21241575](https://www.openstreetmap.org/relation/21241575) Cathedral → Pacific Mall | 26 |
| 21A | [21241576](https://www.openstreetmap.org/relation/21241576) Pacific Mall → Cathedral | 32 |
| 22A | [21241366](https://www.openstreetmap.org/relation/21241366) Ouano → Cathedral | 24 |
| 22A | [21241367](https://www.openstreetmap.org/relation/21241367) Cebu City → Ouano | 26 |
| 22D | [3208008](https://www.openstreetmap.org/relation/3208008) Cebu City → Ibabao | 28 |
| 22D | [3208066](https://www.openstreetmap.org/relation/3208066) Ibabao → Cebu City | 24 |
| MI-03A | [3171851](https://www.openstreetmap.org/relation/3171851) Direction unspecified | 0 |
| MI-04A | [20605538](https://www.openstreetmap.org/relation/20605538) SM J Mall → Tamiya | 6 |
| MI-04A | [20605539](https://www.openstreetmap.org/relation/20605539) Tamiya → SM J Mall | 15 |
| MI-04A | [20605540](https://www.openstreetmap.org/relation/20605540) Parkmall → Tamiya | 10 |
| MI-04A | [20605541](https://www.openstreetmap.org/relation/20605541) Tamiya → Mandaue City | 14 |

The 339 entries refer to 185 distinct OSM platform nodes. They include
named platforms and entry-only platforms in relation order. Exit-only nodes,
vehicle stop positions and a final entry-only node on 20605538 are excluded.
Check the latter against the Tamiya service. Compare MI-04A variants and
22D endpoints with the operator before assuming the same code identifies
the same service. Review 04H and MI-03A independently for any return trip.

The preview leaves boarding sides blank. Saved drafts mark them as
“Boarding side unconfirmed”. Check the path, signboard, boarding permission
and street side locally. Remove unsuitable pins, replace the OSM direction
label and complete missing details before verification.

## Incomplete geometry

[osm-fragments.geojson](../../db/inventory/osm-fragments.geojson) is for GIS
inspection only. Each MultiLineString preserves the original ways separately.
The matching `ways` array records each way ID and member role in order.

| Code | Relations | Review needed |
| --- | --- | --- |
| 21D | [Odd](https://www.openstreetmap.org/relation/3210109), [even](https://www.openstreetmap.org/relation/3211723) | Separate variants with mixed way roles and gaps. Neither lists platforms. Follow the [pilot checklist](PILOT.md). |
| 22I | [3207277](https://www.openstreetmap.org/relation/3207277) | Mixed way roles and gaps |
| 23 | [3172364](https://www.openstreetmap.org/relation/3172364) | Disconnected streets |
| 23D | [3162038](https://www.openstreetmap.org/relation/3162038) | Disconnected streets |
| 25 | [3279746](https://www.openstreetmap.org/relation/3279746) | Mixed way roles and gaps |
| 44 | [3183060](https://www.openstreetmap.org/relation/3183060) | Disconnected streets and an ambiguous way role |

## No matching reference

**15, 20B, 22G, 24, 24G, 46, MI-01A, MI-02B and MI-03B** had no matching
route reference in the [regional query](../../db/inventory/cebu-routes.overpassql).
Check alternate service names and current operator records. The absence of
a mapped reference cannot establish whether a service operates.

## Sources and limits

The audit compared the inventory with public road transit relations in the
query bounds. It used exact codes plus the two explicit 21D variants. Only
ordered version 2 paths with shared street endpoint node IDs and unambiguous
way roles entered the preview. Connectivity alone cannot establish current service.
See [refresh instructions](../../db/README.md#openstreetmap-coverage-check).

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright),
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
