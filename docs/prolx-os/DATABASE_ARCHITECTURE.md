# Database Architecture

All Prolx OS migrations live in `supabase/migrations/202612030001` through `202612030013`.

## Schema Domains
1. **Security & Public Intake (`0001`, `0008`)**: `profiles`, `contacts`, `consultations` (`consultation_occupied_slots`), private storage policies (`attendance_proofs`, `invoices`, `letters`).
2. **Organization & Access (`0002`, `0009`)**: `organizations`, `departments`, `offices`, `teams`, `team_memberships`, `employees`, `workspace_roles`, `prolx_audit_logs`.
3. **Operations & Performance (`0003`, `0010`)**: `projects`, `tasks`, `milestones`, `project_risks`, `timesheets`, `daily_standups`, `employee_goals`, `performance_reviews`, `change_requests`, `support_tickets`.
4. **Attendance & Calendars (`0004`, `0009`, `0013`)**: `attendance` (`engine_version = 2`), `attendance_events` (idempotent UUIDs), `break_sessions`, `work_schedules`, `holidays`, `company_events`, `attendance_corrections`.
5. **HR & Leave (`0005`, `0009`)**: `leave_types`, `leave_balances`, `leave_requests`, `recruitment_applications`, `onboarding_checklists`, `offboarding_records`, `office_assets`.
6. **CRM & Finance (`0007`, `0011`)**: `leads`, `client_companies`, `deals`, `invoices`, `invoice_items`, `invoice_payments`, `expenses` (`PKR`/`USD`/`EUR`/`GBP`), `payroll_runs`, `payslips`.
7. **Communication, Jobs & Analytics (`0006`, `0012`, `0013`)**: `notifications`, `conversations`, `conversation_members`, `messages`, `job_runs`, `prolx_analytics_bundle`.

