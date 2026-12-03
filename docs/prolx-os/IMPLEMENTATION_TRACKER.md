# Implementation Tracker

States: `Not Started` | `In Progress` | `Implemented` | `Tested` | `Blocked` | `Accepted`

| Work Package / Feature | State | Notes |
| --- | --- | --- |
| Phase 1: Contacts & Consultations RLS + Slot Uniqueness | Implemented | Migration `202612030001`; live Supabase apply pending. |
| Phase 1: Seed Portfolio Admin Guard & Overview Stats | Tested | Verified in `seed-portfolio/route.ts` & `overview-panel.tsx`. |
| Phase 2: Multi-role Workspaces & Switcher (8 workspaces) | Implemented | `202612030002`, `202612030016`, `shell-client.tsx`, `workspaces/[workspace]/page.tsx`. |
| Phase 2: Organization (Offices, Departments, Teams) | Implemented | `202612030009` + `organization` section. |
| Phase 3: Attendance Engine V2, Breaks & Offline Queue | Tested | Server RPC `202612030004`, `202612030016`, `AttendanceCommandCenter`, unit-tested. |
| Phase 3: Corrections, Work Schedules, Holidays, Absence Job | Implemented | `202612030009`, `202612030013`, `202612030016` (10-char validation, duplicate guard). |
| Phase 3: Legacy Attendance Reconciliation & Unblocking | Tested | `202612030016` + `LegacyReconciliationQueue`; unit-tested. |
| Phase 4: HRMS (Directory, Leave, ATS, Onboarding, Offboarding, Assets) | Implemented | `202612030005`, `202612030009`, `202612030016` (legacy `leave_requests`/`leave_balances` backfill). |
| Phase 5: Corporate Ops (Projects, Milestones, Risks, Tasks, Standups, Timesheets) | Implemented | `202612030003`, `202612030010`, `prolx_directory_members`. |
| Phase 6: Staff Self-Service Overview & Profile/Certificates | Implemented | `StaffOverview`, `AttendanceCommandCenter`, `ProfileSection` (no legacy staff-tools dependency). |
| Phase 7: Client Portal (Projects, Milestones, Invoices, Change Requests, Tickets) | Implemented | Client-isolated RPCs + `renderWorkspaceOverview` + `ProfileSection`. |
| Phase 7: Sales & CRM (Leads, Companies, Deals, Closed-Won Conversion) | Implemented | `202612030003`, `202612030011`, `renderWorkspaceOverview`. |
| Phase 7: Finance & Accounts (Atomic Invoices, Payments, Expenses, Payroll) | Tested | Payroll & invoice math unit-tested; `202612030007`, `202612030011`, `renderWorkspaceOverview`. |
| Phase 8: Communication, Notifications, Outbox & Background Jobs | Implemented | `202612030012`, `202612030013` (`notification_outbox`, `absence-check`). |
| Phase 9: Recharts Analytics & CSV Export | Tested | `analytics-charts.tsx`, `weekly-hours-chart.tsx`, `export-csv-button.tsx`. |
| Phase 10: Prolx Academy Exclusion | Accepted | `/academy` preserved untouched; absent from all 8 operational workspaces. |
| V3.0 Redesign: Dark Collapsible Sidebar, Topbar, Access Manager & 8 Overviews | Implemented | `shell-client.tsx`, `ui-primitives.tsx`, `access-manager.tsx`, `workspace-overviews.tsx`. |
| V4.0 Consolidation: Legacy Dashboard Retirement (`/dashboard` unified) | Implemented | `dashboard/page.tsx` routes all roles to Prolx OS; `DocumentsHub` & `CmsHub` embedded. |
| V4.0 Database Repair: `projects.name`, `performance_reviews`, `employees` backfill | Pending Apply | `202612030017_prolx_v4_schema_and_rls_repair.sql` authored; apply in Supabase SQL Editor. |
| V4.0 Avatars, Directory & Work Locations (GPS + WFH Requests) | Implemented | `avatar-image.tsx`, `employee-directory.tsx`, `work-location-manager.tsx`, `work-calendar.tsx`. |
| V5.0 Module A: Leave Management 2.0 (Policies, Ledger, Schedule Calc, HR/Employee Dashboards) | Applied & Implemented | `202612030019_prolx_leave_v2.sql` verified applied in live Supabase; UI & unit tests complete. |
| V5.0 Module B: Corporate Letter & Agreement System 2.0 (Templates, Branding, QR Verification, PDF/DOCX, Email) | Implemented | `202612030020_prolx_letters_v2.sql` applied; `202612030021_prolx_letters_v21_repair.sql` authored to replace `company_letters_letter_type_check` with `letter_templates` FK (apply in Supabase SQL Editor). |
