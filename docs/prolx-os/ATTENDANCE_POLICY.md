# Attendance Policy & Reset Architecture (Prolx OS 4.0)

## 1. Controlled Attendance Reset & Archival
- **Migration:** [`202612030018_prolx_attendance_v4_reset_and_automation.sql`](file:///d:/prolx/prolx/supabase/migrations/202612030018_prolx_attendance_v4_reset_and_automation.sql)
- **Non-Destructive Archival:** Historical records (`719` legacy `engine_version = 1` rows and `84` open unreconciled sessions) are backed up into `public.attendance_archive` and marked `archived_at = now()` with `reset_generation` incremented. No employee profiles, leave records, payroll runs, invoices, or CMS data are deleted.
- **Commencement Date:** Configurable in `public.attendance_policies` (default `2026-12-03`, `Asia/Karachi`). Active dashboards, monthly reports, and automatic absence checks ignore archived rows and dates before `commencement_date`.
- **Stale Event Quarantine:** `attendance_events` from prior reset generations are marked `quarantined = true` so offline events cannot reopen archived sessions.

## 2. Active Session, Break & Timer Engine
- `prolx_record_attendance` ignores archived / `engine_version = 1` rows so legacy sessions never block fresh check-ins.
- `check_out` computes and stores authoritative `total_minutes` (closed session seconds minus unpaid break seconds).
- `AttendanceCommandCenter` deducts both `closed_break_seconds` and any currently open break from the live working-time timer.
- Approved `work_location_requests` automatically classify check-ins as `Working From Home` (`work_mode = 'wfh'`).

## 3. Automatic Absence Rules (`prolx_run_absence_check`)
Before marking an employee absent for `yesterday` (`Asia/Karachi`), the server verifies:
1. `auto_absence_enabled = true` and `target_date >= commencement_date`.
2. Active profile (`status = 'active'`) and active/probation employment (`joining_date <= target_date`).
3. Assigned default `work_schedules` includes `target_date` ISO weekday.
4. No matching `holidays` record (org, office, or department scope).
5. No approved `leave_requests` covering `target_date`.
6. No existing non-archived `attendance` or pending `attendance_corrections` record.
7. Supports `p_dry_run = true` preview and sends idempotent in-app notifications.

## 4. HR Manual Attendance & Period Locking
- `prolx_hr_mark_attendance` allows HR and Executive users to mark/correct attendance (`present`, `late`, `absent`, `half_day`, `office`, `wfh`, `field`, `remote`) with `previous_status`, `correction_reason`, and audit trail.
- Dates on or before `attendance_policies.locked_before_date` cannot be modified by HR without Executive override.
