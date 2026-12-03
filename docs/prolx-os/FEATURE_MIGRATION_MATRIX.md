# Feature Migration Matrix

| Area | Classification | Target Implementation |
| --- | --- | --- |
| Supabase Auth & `profiles` | REFACTOR | Preserve Auth identities; enforce `workspace_roles` for multi-role access. |
| 3 Legacy Dashboards & Fixed Stats | REPLACE | 8 scoped workspaces at `/dashboard/workspaces/[workspace]` + `prolx_analytics_bundle`. |
| `contacts` & `consultations` RLS | REPAIR | Restored RLS, slot uniqueness, and `consultation_occupied_slots()` (`202612030001`). |
| Attendance & Locations | REFACTOR | Server-authoritative `prolx_record_attendance`, `break_sessions`, `offices` geofences, `IndexedDB` offline queue, `attendance_corrections`. |
| Work Schedules, Holidays, Leave | EXTEND | `work_schedules`, `holidays`, `company_events`, `leave_types`, `leave_balances`, `leave_requests`. |
| Projects & Tasks | EXTEND | Operational `projects`, `tasks`, `milestones`, `project_risks`, `timesheets`, `daily_standups` (separate from public `portfolio_projects`). |
| HR Recruitment, Onboarding, Performance | EXTEND | `recruitment_applications`, `onboarding_checklists`, `offboarding_records`, `performance_reviews`, `employee_goals`. |
| Sales & Client Portal | EXTEND | `leads`, `client_companies`, `deals` (with Closed-Won project creation), `change_requests`, `support_tickets`. |
| Finance, Invoices & Payroll | EXTEND | Atomic `prolx_save_invoice`, `invoice_payments`, multi-currency `expenses`, `payroll_runs`, `payslips`. |
| Communication & Notifications | EXTEND | `notifications`, `conversations`, `conversation_members`, `messages`. |
| Scheduled Jobs & System Health | REPAIR | `job_runs`, `prolx_run_job`, `prolx_trigger_job`, `CRON_SECRET` enforcement. |
| Public Website CMS & Certificates | RETAIN | Preserved under `/dashboard?view=legacy` and public routes (`/certificates`, `/blog`, `/portfolio`). |
| Prolx Academy | DEFER | Excluded from operational dashboards; `/academy` preserved untouched. |

