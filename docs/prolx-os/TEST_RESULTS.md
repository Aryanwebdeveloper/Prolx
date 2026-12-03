# Test Results

## Automated Checks Executed (3 December 2026 — Prolx OS 4.0)

1. **Unit Tests (`node --test tests/prolx-os.test.mjs`)**
   - `distanceMeters` Haversine 150m entry / 200m exit geofence math: **PASS**
   - `escapeCsvCell` RFC-4180 CSV quoting: **PASS**
   - `computePerformanceScore` 30/30/20/10/10 weighting: **PASS**
   - `computeNetPay` payroll net-pay calculation & 0-clamp: **PASS**
   - `invoice total calculation and partial payment settlement`: **PASS**
   - `absence check skips holidays, non-working schedule days, and approved leaves`: **PASS**
   - `correction reason requires at least 10 non-whitespace characters`: **PASS**
   - `historical open legacy session does not block today check-in`: **PASS**
   - `legacy closed attendance computes minutes accurately without fabricating open checkouts`: **PASS**
   - **Summary:** 9/9 passed, 0 failed.

2. **TypeScript Type Check (`npx tsc --noEmit`)**
   - **Result:** PASS (exit code 0).

3. **Production Build (`npm run build`)**
   - **Result:** PASS (exit code 0; 29/29 routes compiled and generated).

4. **Live Supabase Authenticated Probe (`scratch/probe_auth.mjs`, `scratch/probe_all_rpcs.mjs`)**
   - **Pre-`202612030017` findings:** Reproduced `42703` on `prolx_projects`, `prolx_tasks`, `prolx_milestones`, `prolx_risks`, `prolx_timesheets` (`projects.name` missing on legacy `projects.title` table) and `prolx_performance_reviews` (`profile_id` missing on legacy `performance_reviews` table); `prolx_task_assignees` returned `0 rows` due to unbackfilled `employees.department_id`; `workspace_roles` returned `0 rows` for `hr` due to `executive`-only RLS.
   - **Status of `202612030017`:** Authored and `42P13` fixed; awaiting SQL Editor apply in Supabase before re-running live probe.
