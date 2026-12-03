# Prolx OS 4.0 — Database Repair Report

**Date:** 3 December 2026  
**Target Supabase Project:** `kwovoytawechpatjfevi.supabase.co`  
**Pending Migration File:** [`202612030017_prolx_v4_schema_and_rls_repair.sql`](file:///d:/prolx/prolx/supabase/migrations/202612030017_prolx_v4_schema_and_rls_repair.sql)

## Live Database Findings & Reproduced Errors

| Affected Module | Observed Error Code | Root Cause | Repair Implemented |
| --- | --- | --- | --- |
| **Projects (`prolx_projects`)** | `42703` (`column p.name does not exist`) | Legacy `public.projects` table used `title` instead of `name`, so `create table if not exists` in `202612030003` was a no-op and `alter table` omitted `name`. | Added `projects.name`, backfilled from `title`, added sync trigger `trg_prolx_sync_project_name_title`, and updated all RPCs to use `coalesce(nullif(trim(p.name), ''), p.title)`. |
| **Task List (`prolx_tasks`)** | `42703` (`column p.name does not exist`) | `prolx_tasks` joined `public.projects p` and selected `p.name`. | Updated `prolx_tasks` in `202612030017` to use `coalesce(nullif(trim(p.name), ''), p.title)`. |
| **Project Milestones (`prolx_milestones`)** | `42703` (`column pr.name does not exist`) | `prolx_milestones` joined `public.projects pr` and selected `pr.name`. | Updated `prolx_milestones` in `202612030017` to use `coalesce(nullif(trim(pr.name), ''), pr.title)`. |
| **Project Risks (`prolx_risks`)** | `42703` (`column pr.name does not exist`) | `prolx_risks` joined `public.projects pr` and selected `pr.name`. | Updated `prolx_risks` in `202612030017` to use `coalesce(nullif(trim(pr.name), ''), pr.title)`. |
| **Project Timesheets (`prolx_timesheets`)** | `42703` (`column pr.name does not exist`) | `prolx_timesheets` joined `public.projects pr` and selected `pr.name`. | Updated `prolx_timesheets` in `202612030017` to use `coalesce(nullif(trim(pr.name), ''), pr.title)`. |
| **Change Requests (`prolx_change_requests`)** | `42703` (`column pr.name does not exist`) | `prolx_change_requests` joined `public.projects pr` and selected `pr.name`. | Updated `prolx_change_requests` in `202612030017` to use `coalesce(nullif(trim(pr.name), ''), pr.title)`. |
| **Performance Reviews (`prolx_performance_reviews`)** | `42703` (`column pr.profile_id does not exist`) | Legacy `public.performance_reviews` table used `employee_id` and `review_period` instead of `profile_id`, `organization_id`, and `period_label`. | Added missing columns to `public.performance_reviews`, backfilled from `employee_id` / `review_period`, and updated `prolx_performance_reviews`. |
| **Task Assignment Prerequisites (`prolx_task_assignees`)** | `0 rows` (empty prerequisite) | All 28 `public.employees` rows had `department_id = null` and `designation = null` despite legacy `profiles.department` / `profiles.designation` values. | Backfilled `employees.department_id`, `designation`, `joining_date`, `manager_id` from `public.profiles` matching `public.departments`; added actionable prerequisite links in UI. |
| **Access Management (`workspace_roles`)** | `0 rows` for HR (`42501` for non-exec) | `workspace_roles_read` RLS policy only allowed `executive`, hiding role assignments from `hr` and own-role checks; `prolx_accounts` omitted `avatar_url`. | Expanded `workspace_roles_read` to `executive`, `hr`, and `profile_id = auth.uid()`; added `avatar_url` and `employee_code` to `prolx_accounts`; guarded `prolx_revoke_role` against removing final org admin. |
| **Work Schedules & Holidays** | Genuine empty state (`0 rows`) | `work_schedules`, `holidays`, `offices`, and `teams` tables had 0 rows in the live DB. | Seeded default `Standard 5-Day Shift (PKT)` schedule when empty; added `OrganizationSetupChecklist` and `WorkCalendar` UI. |
| **Legacy Attendance Sessions** | 26 open `engine_version = 1` rows | Historical open sessions prior to today (`Asia/Karachi`) remained unclosed. | Preserved historical timestamps in `prolx_legacy_attendance_queue` for HR reconciliation without fabricating checkouts. |

## Remaining Limitation
- `.env` contains Supabase REST/Auth/Storage keys (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) without a direct Postgres `DATABASE_URL` or `psql`/`supabase` CLI, so [`202612030017_prolx_v4_schema_and_rls_repair.sql`](file:///d:/prolx/prolx/supabase/migrations/202612030017_prolx_v4_schema_and_rls_repair.sql) must be applied in the Supabase SQL Editor (or via `supabase db push` once linked).

