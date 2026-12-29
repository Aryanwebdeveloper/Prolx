# Prolx V4 Owner Guide — Recruitment, Hiring Workspace & Website Updates

## 1. Where Job Applications Appear (1-Click & Filtered Paths)
1. **1-Click from Dashboard Overview**:
   - Open **CEO / Super Admin → Overview**.
   - Click the **New applications** KPI card at the top left. This opens **Recruitment → Applications** filtered to new applicants.
2. **Direct Navigation (CEO / Super Admin & HR)**:
   - Open **People & HR → Recruitment** in the sidebar.
   - Use the **Applications** tab to search, filter by job (including closed roles + **All jobs**), stage, type (Job / Internship), reviewer, or rating.
3. **By Opening (Jobs & internships)**:
   - Open **Recruitment → Jobs & internships**.
   - Every opening displays its live application count (even after closure or archiving).
   - Click **View applications (N)** on **Sales & Marketing** (or any role) to open the exact same Applications list filtered to that opening.
4. **Legacy Recovery (Executive Only)**:
   - Open **Recruitment → Needs matching** to review any pre-V4 unlinked applications or contact-only submissions, inspect the suggested vacancy and reason, and confirm a match safely (audited, reversible, zero duplicates on re-run).

## 2. End-to-End Walkthrough (Sales & Marketing Internship)
1. **Create / Publish Opening**: Go to **Recruitment → Jobs & internships → New Opening**. Enter title (`Sales & Marketing`), type (`Internship`), department (`Marketing`), workplace (`BIC Aust`), paid/unpaid status, responsibilities, requirements, deadline, and 5-star (or 6-star) scale. Save as **Open**.
2. **Apply Publicly**: Share the copied `/careers/<job-id>` link. Applicants fill Full Name, Email, optional WhatsApp (Pakistani `03XXXXXXXXX` auto-normalizes to `+923XXXXXXXXX`), Portfolio/LinkedIn, Communication Preference, Motivation, and optional PDF CV (≤ 5 MB, stored in private bucket `recruitment-cvs`). No account required.
3. **Review & Shortlist**: Open **Recruitment → Applications**, click **Shortlist** directly or click the candidate's name to open their full profile (**Overview**, **Interview**, **Notes**, **History**).
4. **Schedule Interview**: Click **Schedule interview** (defaults to `Asia/Karachi`, checks interviewer schedule conflicts). Use **Email** (editable template, explicit **Send**, `mailto:` fallback if mail is unconfigured) or **Open WhatsApp** (editable message, logs `link_opened`, never auto-sends).
5. **Live Interview Scorecard**: Open the **Interview** tab during the call. Vacancy responsibilities sit beside the candidate's motivation. Rate overall (`4/5` or `5/6`) and Sales & Marketing criteria (Communication, Lead research, Outreach approach, Listening, Follow-up). Notes autosave with timestamps and stale-edit protection.
6. **Human Decision**: Change stage via the pinned stage selector (final stages require explicit confirmation and never silently email rejections or offers).

## 3. Database Migration & Rollback Instructions (Staging First — Production Unchanged)
- **Migration file**: `supabase/migrations/202612290001_prolx_v4_recruitment.sql`
- **Rollback file**: `docs/v4-recruitment-rollback.sql`
- **Before running on production**:
  1. Take a full Supabase database snapshot/backup.
  2. Apply `202612290001_prolx_v4_recruitment.sql` in Supabase SQL Editor or via `supabase db push` after owner sign-off.
  3. Open **CEO / Super Admin → Recruitment → Needs matching** and confirm the 1 existing pre-V4 `Sales And Marketing` unlinked application (`job_id = NULL`) against `f7d1bddd-5979-4c78-8681-f32e87966f98`.
  4. Verify `recruitment-cvs` and `career-applications` buckets are both `public = false` in Supabase Storage.
- **To roll back**: Run `docs/v4-recruitment-rollback.sql`. It safely drops V4 RPCs, child tables, and indexes while preserving all rows in `recruitment_applications`, `career_jobs`, and `contacts`.

## 4. Required Environment Variables (Names Only — No Values)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_SITE_URL`
- `RESEND_API_KEY` (optional; if unset, composer shows missing config and provides `mailto:` fallback)
- `RESEND_FROM_EMAIL` / `EMAIL_FROM`
- `PUBLIC_CONTACT_EMAIL`
- `ADMIN_NOTIFICATION_EMAIL`
- `PROLX_EMAIL_DRY_RUN` (set to `1` in local/staging tests to simulate email delivery without contacting real addresses)
- `PROLX_REVIEW_APPROVED` (set to `true` in production when founder review approval is active)

## 5. Pending Live Configuration / Owner Confirmation Before Production Release
- **Office Address Confirmation**: Preview uses `IT Park East, Havelian, Abbottabad, Khyber Pakhtunkhwa, Pakistan`. Confirm whether "East" is the official building name or a reference to AUST before production release.
- **Production Migration Approval**: Production database and live deployments were left completely unchanged per instructions. Apply the V4 migration only when you approve.
- **Resend Domain Verification**: Confirm `RESEND_API_KEY` and sender domain (`prolx.cloud`) are active in Resend for live applicant acknowledgements and HR alerts.
