# Mandaue pilot · 21D

**Awaiting field verification.** The local inventory contains a route draft.
No direction, boarding point or path has been assumed. Leave it unpublished
until a local source confirms the service. Start with one confirmed place
to board in each direction.

## Reconcile the references

[JTransit](https://www.jtransit.app/routes/21D) lists 59 outbound and 57
inbound entries. The [Cebu route guide](https://cebujeepneys.weebly.com/21d.html)
distinguishes odd and even variants. Confirm which signboards, terminals
and streets are in service before grouping trips under one code.

Use a copy of the [21D worksheet](../../db/inventory/21D-field.csv).
The first three columns come from the [December 19 inventory](../../db/inventory/jtransit.json).
The order includes repeated intersections. Treat them as search references
only. Route data © OpenStreetMap contributors via JTransit, licensed under
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

| Listed trip | Starting reference | Mandaue cross-check | End reference |
| --- | --- | --- | --- |
| Outbound | P. Burgos St & Urdaneta | #55 A. C. Cortes Ave & Rizal St | National Hwy & Rizal St |
| Inbound | National Hwy & Rizal St | #12 A. C. Cortes Ave & Rizal St | P. Burgos St & Urdaneta |

## Collect evidence

1. Confirm the route code, any variant and the signboard destination with
   a local operator or a current posted route sheet. Record the date and
   reference separately for each direction.
2. Trace the actual roads and turns on each trip. Keep separate route
   sketches or GeoJSON lines. Never reverse one line to create the other.
3. For each confirmed boarding point, record the landmark, exact street
   side, boarding coordinates and travel order. Flag pass-throughs, offsets
   from intersections and places where boarding is prohibited. Leave
   unresolved rows blank. Keep private commuter locations out of the sheet.
4. Open [local admin](http://localhost:3000/admin), expand 21D, edit the
   confirmed route name and add each direction. Draw only the observed
   route. Enter confirmed points and sides, then preview and save drafts.
5. Use [Review](../../README.md#review-and-publish) to record evidence.
   Activate only confirmed records for the private preview. If anything
   disagrees, deactivate the affected assignment, correct the draft and
   verify again. Keep unresolved directions out of public search.

## Phone acceptance log

Use the [HTTPS preview](../../README.md#phone-preview) with a trusted
certificate. The phone must be able to reach the preview host throughout
the test. Bring it onto a trusted field network if needed. Record a stop
reference and the device/browser, never the tester’s precise GPS fix.

| Check | Expected result | Device, date and observed result |
| --- | --- | --- |
| Outbound · GPS then pin at the same spot | 21D, observed destination, correct side and outbound path within 300 m | Pending |
| Inbound · GPS then pin | Corresponding return signboard, side, stop sequence and path | Pending |
| Deny location | Manual pin works without a login | Pending |
| Beyond coverage | Empty state, wider radius and move-pin options | Pending |
| After corrections | Both methods agree with the updated field evidence | Pending |

Run `npm run preview:check` again and check any additional access logs
before release. Record discrepancies and retest each affected stop. Release
only when a commuter can pick the right jeepney and boarding side and
confirm the direction on a real phone.
