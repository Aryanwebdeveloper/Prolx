# Holiday & Leave Policy

1. **No Hardcoded Weekends:** Weekly working days are configured per `work_schedules.working_days` (ISO weekday array `1..7`, e.g., `[1,2,3,4,5]`).
2. **Holiday Types:** `holidays` supports `public`, `national`, `religious`, `company`, and `office_closure` with date ranges, `is_half_day`, `is_paid`, and optional `office_id`/`department_id` scoping.
3. **Automatic Absence Validation:** Before marking an active employee absent on a past business day, `absence-check` verifies:
   - The date is a scheduled working day in the applicable `work_schedules`.
   - The date is not covered by an applicable `holidays` record.
   - The employee does not have an `approved` `leave_requests` record covering that date.
   - No `attendance` record or pending `attendance_corrections` record exists for that date.
4. **Leave Balances & Self-Approval:** `leave_requests` enforce overlapping-date checks, non-negative `leave_balances` when `tracks_balance = true`, and block self-approval in `prolx_review_leave`.

