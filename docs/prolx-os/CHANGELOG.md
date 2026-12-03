# Changelog

## 2026-12-03 — Prolx OS V2.0 Full Implementation Pass
- Added migrations `202612030009`–`202612030013` covering offices/geofences, teams, work schedules, holidays, company events, attendance corrections, ATS recruitment, onboarding/offboarding, office assets, milestones, risks, timesheets, standups, performance reviews, client companies, deals, payments, multi-currency expenses, payroll/payslips, notifications, notification outbox, conversations/messages, analytics bundle, and `absence-check` / monthly attendance report RPCs.
- Added Recharts analytics, IndexedDB offline attendance queue + Haversine geofence check, Notification Center, `Ctrl+K` Command Search, and CSV Export across all 8 workspaces.
- Connected public `/careers` and `/support` intake forms to `recruitment_applications` and `support_tickets`.
- Added `/api/cron/absence-check` route and `tests/prolx-os.test.mjs`.
- Established persistent engineering docs in `docs/prolx-os/`.

