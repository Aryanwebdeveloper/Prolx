# Staff attendance | local implementation and acceptance record

**Release status** — migration prepared and exercised in an isolated database only. No hosted catalog, coordinates, staff, duplicates, policies, or payroll records were queried or changed. No staff sign-in was attempted. This is a source-level diagnosis with synthetic reproductions. The branch, actual pin and deployed function versions remain unverified.

## Reproduced causes

1. In 202612040003_prolx_attendance_location_fix.sql the staff overview reads only a.date = today_pkt. The write RPC locks any open unarchived engine 2 row for this user, regardless of date. The fallback page also used a UTC calendar date. An overnight record can therefore disappear from the card and still cause the database exception. The error refers to attendance. Authentication is independent.
2. The SQL location loop chose the closest active office, while the assignment was primarily descriptive. The client also accepted some readings above the configured accuracy threshold. QR verification rounded distance, raised the allowable uncertainty to at least 100 m and ignored the uncertainty envelope. Manual GPS-required entry rejected only selected outside classes. A missing pin, an uncertain boundary and the wrong branch could give different answers across these paths.
3. Reopening a day appends to sessions on the same attendance row. Its ID alone cannot protect a subsequent session against an old checkout. Previous forms generated new request IDs on render. The old server recognized duplicate IDs without matching the full payload.

## Changes and scope

- supabase/migrations/202612180001_shift_recovery.sql replaces the overview and verifier and wraps the existing v3 function in one transaction. It retains the original per-user advisory lock, active-row index, daily records, breaks and calculation functions. The new private receipt stores a payload digest and result per organization, user and key. Status resolves the latest check-in event on the active row. Duplicate open attempts converge, and checkout and break actions require that event ID. Existing open rows lacking a matching event require HR reconciliation.
- The existing attendance table has user scope and the engine restricts attendance to the organization with slug prolx. The wrapper requires that organization, staff authorization and a matching employee. It does not introduce multi-company attendance storage. Verify the actual partial index definition and membership model before use. Other companies are denied. Generalization to additional organizations requires a separate reviewed data migration.
- src/app/api/attendance/event/route.ts authenticates status and writes. src/components/prolx-os/shift-actions.tsx handles status refresh, recovery and explicit GPS. src/components/prolx-os/attendance-command-center.tsx retains totals, diagnostics and the HR correction drawer. The workspace fallback prioritizes open rows. Foreground checks replace continuous acquisition in attendance-location-provider.tsx. The dedicated mobile verification route and page now pass observation time and use the server verifier.
- src/lib/prolx-os/geofence.ts aligns the local estimate. src/components/prolx-os/work-location-manager.tsx adds save confirmation to the existing coordinate, circular map, assignment and audit workflow. No branch was assigned or radius changed. The saved pin is the reference. src/lib/prolx-os/offline-attendance.ts protects a full queue from evicting its oldest item. Old actions without actor/session binding require review. An offline save is not a successful clock event.
- For GPS-required entry the preview uses the proposed conservative rule. Haversine distance uses WGS84 degrees and a 6,371,000 m sphere. Compare unrounded d+a ≤ r for inside and d−a > r for outside. Otherwise retry. Existing accuracy caps apply. The server limit defaults to 30 seconds in attendance_policies.fix_max_age_seconds. The client samples for up to 9.5 seconds, rejects readings older than 15 seconds and checks for conflicting accuracy circles. The server rejects more than five seconds of future skew. GPS alone cannot prove attendance. This change to uncertain entry and the effect of ending automatic tracking on verified minutes require HR approval and shift testing before rollout. Confirm remote exemptions, explicit location checks, legacy/offline clients and checkout policy before enabling.
- Sensitive coordinates stay in existing authorized evidence paths. Validate retention, grants and receipt retention with the data owner. The local test does not prove hosted RLS, audit completeness or live HR approval behavior. The migration extends the existing HR review function with organization checks, actor, submitted reason and before/after values.

## Test evidence

Run node --test tests/*.test.mjs, node tests/shift-integration.cjs and node tests/shift-browser.cjs. The last two need a locally available @electric-sql/pglite and Playwright with Chrome, respectively. These were resolved from existing local dependency caches. No dependency was installed into the project. Raw logs are in outputs/v2/sql.log, browser-shift.log, tests.log and final-journey.log.

| Synthetic case | Expected and observed |
| --- | --- |
| Radius 100 m at 35 ±8 and 145 ±8 | Inside and outside respectively. Outside request blocked with no open row. |
| 95 ±15 and 105 ±15 | Both uncertain. No open row. |
| 90 ±10 and 110 ±10 | Inside and uncertain respectively. |
| 1 ±99, stale timestamp, missing pin, closer unassigned office | Low accuracy, expired, setup required, outside assigned office. Zero open rows before valid entry. |
| Ten concurrent handler calls across two device IDs | Ten HTTP 200 results. One active row and nine existing-session responses. PGlite serializes on one connection. Separate PostgreSQL connections still need a race test. |
| Previous business date | Status found the prior open session. The test restored the fixture date before same-day reopening. |
| Lunch start/end, checkout twice, reopen, delayed old checkout | Break appeared and cleared. One checkout event, two sessions on one daily row, one open interval. Changed payload and stale target rejected. |
| Other organization, anonymous access | Synthetic guard returned 403 for other organization. Anonymous local GETs returned 401. Dashboard redirected. |
| Permission denied, conflicting fixes, network loss after commit, reload, checkout, 503 | Chromium component with mock API. No writes on denial/conflict, watchers cleared, one simulated committed entry, 9:12 AM Karachi and prior date after reload, one targeted checkout, no check-in while unknown. |
| HR correction | Staff review denied. Synthetic HR approved a closed request for another employee. The audit fixture captured original and revised values, reviewer ID and reason. Existing totals and intervals following retroactive corrections still need payroll review. |
| Rollback and reapply | Passed in isolated PostgreSQL. |

Integration uses the repository's Next handler, migration, original v3 engine, totals and Haversine functions on a reduced schema. Auth and the Supabase adapter are synthetic. Browser component tests are separate from SQL. No physical presence, real device race, real identity or hosted persistence is inferred.

## Staging checklist and rollback

1. With separate staging authorization, back up and rehearse restore. Verify 202612040003 and later overrides, grants, staff-only RPCs, HR policy, organization timezone and the active partial index. Inspect duplicates read-only by grouping unarchived engine 2 rows with non-null check_in and null check_out by user_id having count(*) > 1. Stop on conflicts or unmatched receipts. Have authorized HR review dated entries with evidence, before/after values, reason and actor. Never guess a checkout.
2. Apply only the reviewed migration and matching app in staging. Test authorized pin change with a synthetic branch, reload, compare radius and coverage to staff status and inspect audit history. Test a second employee, revoked access, forged IDs and independent database connections. Sign in, check in, reload another tab, take a break, cross midnight, check out and compare history and payroll minutes. Exercise pending offline items and a failed write without deleting work.
3. With staff permission on Android Chrome and iPhone Safari, test center, both boundary sides, outdoors, poor indoor reception, approximate/denied location, offline reconnect and late responses. Check fresh timestamps, no background monitoring, accurate time, review requests and admin decisions. All physical tests remain pending.
4. To revert, pause writes, restore the matching application and use docs/shift-rollback.sql only against the reviewed matching baseline. It restores the old function signatures and definitions. It retains receipt data and the additive policy column. Verify row counts, active sessions, breaks, historical totals, grants and indexes against the backup. No reset, cleanup or payroll rewrite is part of this change.

