-- Prolx V4 Recruitment Rollback Script
-- Safely reverts V4 recruitment additions without deleting pre-existing recruitment_applications or contacts data.
-- Review carefully before running. Do NOT execute in production without owner approval.

begin;

-- 1. Drop V4 RPCs
drop function if exists public.prolx_reconcile_legacy_application(uuid, text, uuid, text, uuid, uuid);
drop function if exists public.prolx_schedule_interview_v4(uuid, text, uuid, uuid, timestamptz, integer, text, integer, text, text, text, text, uuid);
drop function if exists public.prolx_save_scorecard_v4(uuid, text, uuid, uuid, integer, text, integer, integer, text, jsonb, text, text, text, text, text, text, text, text, date, text, integer);
drop function if exists public.prolx_update_application_stage_v4(uuid, text, uuid, text, text);
drop function if exists public.prolx_submit_career_application_v4(uuid, text, text, text, text, text, text, text, boolean, boolean, text, text, text, integer, text, text, text);
drop function if exists public.prolx_can_access_application(uuid, text, uuid);

-- 2. Drop V4 child tables (preserves recruitment_applications, career_jobs, and contacts)
drop table if exists public.recruitment_reconciliation_logs;
drop table if exists public.recruitment_communications;
drop table if exists public.recruitment_scorecards;
drop table if exists public.recruitment_interviews;
drop table if exists public.recruitment_interviewers;
drop table if exists public.recruitment_application_events;

-- 3. Drop V4 unique/helper indexes on recruitment_applications
drop index if exists public.recruitment_app_idempotency_uniq;
drop index if exists public.recruitment_app_receipt_uniq;
drop index if exists public.recruitment_app_legacy_contact_uniq;
drop index if exists public.recruitment_app_active_opening_email_uniq;
drop index if exists public.recruitment_app_job_stage_idx;
drop index if exists public.career_jobs_org_status_idx;

-- Note: Columns added to career_jobs and recruitment_applications are intentionally kept nullable/retained
-- on rollback to prevent irreversible data loss. Drop them manually only after exporting a verified backup.

commit;
