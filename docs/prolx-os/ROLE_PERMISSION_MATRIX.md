# Role & Permission Matrix

Authorization is enforced server-side and at PostgreSQL RLS/RPC level via `public.prolx_can(p_workspace, p_org, p_department)` and `public.prolx_require(...)`.

| Workspace | Base Grant Source | Scope | Key Capabilities |
| --- | --- | --- | --- |
| `executive` | `profiles.role = 'admin'` | Organization | Full command center, role grants/revocations, departments, offices, all operations, finance, audit, manual job triggers. |
| `hr` | `workspace_roles` (`hr`) | Organization | Employee directory, offices, schedules, holidays, attendance & corrections, leave, ATS recruitment, onboarding/offboarding, performance, assets. |
| `management` | `workspace_roles` (`management`) | Organization | Projects, milestones, risks, tasks, stand-ups, timesheets, teams, performance, tickets. No payroll or role admin. |
| `team` | `workspace_roles` (`team` + `department_id`) | Department | Scoped to assigned `department_id` only: tasks, projects, milestones, stand-ups, timesheets, performance. |
| `staff` | `profiles.role = 'staff'` or `workspace_roles` (`staff`) | Personal | Own attendance (check-in/out/breaks/offline), corrections, assigned tasks/projects, stand-ups, timesheets, leave requests, schedules/holidays, own performance & payslips. |
| `client` | `profiles.role = 'client'` | Client-isolated | Own projects, milestone approvals/revisions, change requests, own invoices & payments, support tickets, conversations. |
| `sales` | `workspace_roles` (`sales`) | Organization | Leads, client companies, deals, Closed-Won project conversion. |
| `finance` | `workspace_roles` (`finance`) | Organization | Invoices, payments, multi-currency expenses, payroll runs & payslips, timesheet review. |

## Security Rules
- Multi-role users switch workspaces via `/dashboard/workspaces/[workspace]?org=...` without logging out or duplicating attendance records.
- Self-approval is blocked at the database layer (`leave_requests`, `attendance_corrections`, `performance_reviews`).
- Revoked or expired `workspace_roles` take effect immediately on the next RPC call (`revoked_at is null and (expires_at is null or expires_at > now())`).

