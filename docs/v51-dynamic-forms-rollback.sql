-- Prolx V5.1 Dynamic Application Forms Rollback Script
-- Safely drops V5.1 RPCs while preserving all existing career_jobs and recruitment_applications rows & answers.
-- Do NOT run on production without owner approval.

begin;

drop function if exists public.prolx_submit_career_application_v51(
  uuid, text, text, text, text, text, text, text, boolean, boolean, text, text, text, integer, text, text, text, integer, jsonb, jsonb
);
drop function if exists public.prolx_save_job_form_v51(uuid, text, uuid, jsonb, integer);

-- Columns added to career_jobs and recruitment_applications (application_form_config, answers_json, answers_snapshot)
-- are intentionally retained on rollback to prevent irreversible loss of submitted candidate answers.

commit;
