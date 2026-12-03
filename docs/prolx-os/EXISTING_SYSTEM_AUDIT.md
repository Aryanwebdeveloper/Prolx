# Existing System Audit

**Baseline Reference:** `PROLX_AI_HANDOFF.txt` (2 December 2026, commit `7402cdb`) and live repository inspection (3 December 2026).

## Key Findings Verified in Repository
1. **Authentication & Profiles:** Supabase Auth + `public.profiles` (`role`, `status`) + legacy `public.users`. Hardened in `202612030001_prolx_security_and_bookings.sql` so self-signup defaults to `client` / `pending` and cannot self-escalate.
2. **Contacts & Consultations RLS:** Migration `007` previously disabled RLS. Repaired in `202612030001` with strict RLS, `consultation_occupied_slots()`, and unique `(date, time)` slot constraint.
3. **Seed Portfolio Endpoint (`/api/seed-portfolio`):** Verified to enforce `profile.role === 'admin' && profile.status === 'active'` (returns `401`/`403` otherwise).
4. **Legacy Admin Overview (`src/components/admin/overview-panel.tsx`):** Fixed demonstration visitor/lead-source charts were already removed; displays live `getGlobalStats()` counts or `Unavailable`.
5. **Cron Handlers (`/api/cron/attendance-sweep`, `/api/cron/publish-blog`):** Both delegate to `runScheduledJob` (`src/lib/prolx-os/run-job.ts`), which enforces `CRON_SECRET` and uses `service_role` to execute `public.prolx_run_job`.
6. **Invoices & Letters:** `prolx_save_invoice` (`202612030007`) replaces count-based invoice IDs with `prolx_invoice_number` sequence and transactional header+item writes. `company_letters` RLS hardened in `202612030008`.
7. **Storage Buckets:** `attendance_proofs`, `invoices`, and `letters` set to `public = false` in `202612030008`.
8. **Public Intake:** `/careers` and `/support` previously wrote only to `contacts` (and showed browser confirmation). Connected to `prolx_submit_career_application` and `prolx_submit_support_ticket` in `src/app/contact-actions.ts`.

