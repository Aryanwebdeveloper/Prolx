-- Prolx V5.1 | Dynamic Configurable Job Application Forms & Immutable Answer Snapshots
-- Additive, reversible migration. Run in local/staging first; do NOT run on production without owner approval.

begin;

-- 1. Additive form configuration & revision tracking on career_jobs
-- NULL application_form_config distinguishes legacy jobs ("Using previous application form") from explicitly saved definitions.
alter table public.career_jobs
  add column if not exists application_form_config jsonb,
  add column if not exists application_form_version integer not null default 1,
  add column if not exists application_form_updated_at timestamptz;

-- 2. Allow nullable candidate_name and candidate_email on recruitment_applications
-- Supports vacancies where full_name, email, phone, CV, or motivation are hidden or optional.
alter table public.recruitment_applications
  alter column candidate_name drop not null,
  alter column candidate_email drop not null,
  add column if not exists form_version integer not null default 1,
  add column if not exists answers_json jsonb not null default '{}'::jsonb,
  add column if not exists answers_snapshot jsonb not null default '[]'::jsonb;

-- Relax old NOT NULL / length check constraints on candidate_name and candidate_email to permit NULL
-- while still validating any non-null value.
do $$
declare
  c_name text;
begin
  for c_name in
    select conname from pg_constraint
    where conrelid = 'public.recruitment_applications'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%candidate_name%'
        or pg_get_constraintdef(oid) ilike '%candidate_email%'
      )
  loop
    execute format('alter table public.recruitment_applications drop constraint if exists %I', c_name);
  end loop;
end $$;

alter table public.recruitment_applications
  add constraint recruitment_applications_name_v51_check check (
    candidate_name is null or length(trim(candidate_name)) between 1 and 160
  ),
  add constraint recruitment_applications_email_v51_check check (
    candidate_email is null
    or (length(candidate_email) <= 254 and candidate_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
  );

-- Deduplicate active applications by email ONLY when candidate_email IS NOT NULL (never on empty phone or blank email)
drop index if exists public.recruitment_app_active_opening_email_uniq;
create unique index if not exists recruitment_app_active_opening_email_uniq
  on public.recruitment_applications (organization_id, job_id, lower(candidate_email))
  where job_id is not null
    and archived_at is null
    and candidate_email is not null
    and stage not in ('rejected', 'withdrawn');

-- 3. Optimistic-locked Job Form Configuration Save RPC
-- Saving only the application form never alters vacancy status, deadline, created_at, or submitted applications.
create or replace function public.prolx_save_job_form_v51(
  p_org uuid,
  p_workspace text,
  p_job_id uuid,
  p_form_config jsonb,
  p_expected_version integer default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_job record;
  v_next_version integer;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then
    raise exception 'Unauthorized form update' using errcode = '42501';
  end if;

  if p_form_config is null or jsonb_typeof(p_form_config) <> 'object' then
    raise exception 'Valid form configuration object is required' using errcode = '22023';
  end if;

  select id, organization_id, status, application_form_version
  into v_job
  from public.career_jobs
  where id = p_job_id and organization_id = p_org
  for update;

  if not found then
    raise exception 'Vacancy not found in organization' using errcode = 'P0002';
  end if;

  if p_expected_version is not null and v_job.application_form_version <> p_expected_version then
    raise exception 'STALE_FORM_VERSION: Another editor updated this job form (current version %). Reload before saving.', v_job.application_form_version using errcode = '40001';
  end if;

  v_next_version := v_job.application_form_version + 1;

  update public.career_jobs
  set application_form_config = p_form_config,
      application_form_version = v_next_version,
      application_form_updated_at = now(),
      updated_at = now()
  where id = v_job.id and organization_id = p_org;

  perform public.prolx_audit(
    p_org, p_workspace, 'update', 'career_job_form', v_job.id::text,
    jsonb_build_object('from_version', v_job.application_form_version, 'to_version', v_next_version)
  );

  return jsonb_build_object(
    'job_id', v_job.id,
    'version', v_next_version,
    'status', v_job.status,
    'updated_at', now()
  );
end;
$$;

revoke all on function public.prolx_save_job_form_v51(uuid, text, uuid, jsonb, integer) from public, anon, authenticated;
grant execute on function public.prolx_save_job_form_v51(uuid, text, uuid, jsonb, integer) to authenticated;

-- 4. V5.1 Atomic Career Application Submission RPC
-- Supports nullable name/email/phone/CV/motivation, structured answers + immutable snapshot, and stale form version detection.
create or replace function public.prolx_submit_career_application_v51(
  p_job_id uuid,
  p_name text default null,
  p_email text default null,
  p_phone_raw text default null,
  p_phone_e164 text default null,
  p_portfolio text default null,
  p_motivation text default null,
  p_comm_pref text default 'either',
  p_whatsapp_opt_in boolean default true,
  p_email_opt_in boolean default true,
  p_cv_path text default null,
  p_cv_filename text default null,
  p_cv_mime text default null,
  p_cv_size integer default null,
  p_idempotency_key text default null,
  p_payload_hash text default null,
  p_source text default 'careers_web',
  p_expected_form_version integer default null,
  p_answers_json jsonb default '{}'::jsonb,
  p_answers_snapshot jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_job record;
  v_existing record;
  v_app_id uuid;
  v_receipt text;
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_comm text := coalesce(nullif(trim(p_comm_pref), ''), 'either');
  v_display_label text;
begin
  if p_job_id is null then
    raise exception 'A valid job opening is required' using errcode = '22023';
  end if;
  if v_name is not null and (length(v_name) < 1 or length(v_name) > 160) then
    raise exception 'Full name must be between 1 and 160 characters' using errcode = '22023';
  end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception 'Email address format is invalid' using errcode = '22023';
  end if;
  if v_comm not in ('email', 'whatsapp', 'either') then
    v_comm := 'either';
  end if;

  -- Lock vacancy row to prevent close-vs-submit or form-edit race
  select id, organization_id, title, department, status, archived_at,
         application_deadline, rating_scale_max, application_form_version
  into v_job
  from public.career_jobs
  where id = p_job_id
  for update;

  if not found then
    raise exception 'JOB_NOT_FOUND: This position does not exist.' using errcode = 'P0002';
  end if;

  -- Replay idempotency check BEFORE status/version checks so retries of committed submissions return their receipt
  if v_idem is not null then
    select id, receipt_code into v_existing
    from public.recruitment_applications
    where organization_id = v_job.organization_id
      and job_id = v_job.id
      and idempotency_key = v_idem;
    if found then
      return jsonb_build_object(
        'application_id', v_existing.id,
        'receipt_code', v_existing.receipt_code,
        'organization_id', v_job.organization_id,
        'job_id', v_job.id,
        'job_title', v_job.title,
        'form_version', v_job.application_form_version,
        'replayed', true
      );
    end if;
  end if;

  if v_job.archived_at is not null or v_job.status <> 'Open' then
    raise exception 'JOB_CLOSED: This position is no longer accepting applications.' using errcode = 'P0001';
  end if;

  if v_job.application_deadline is not null and v_job.application_deadline <= now() then
    raise exception 'JOB_EXPIRED: The application deadline for this position has passed.' using errcode = 'P0001';
  end if;

  if p_expected_form_version is not null and v_job.application_form_version <> p_expected_form_version then
    raise exception 'FORM_VERSION_CHANGED: The application form was updated while you were filling it out (revision %). Please review and submit again.', v_job.application_form_version using errcode = '40001';
  end if;

  -- Per-opening active deduplication ONLY when an actual email is supplied
  if v_email is not null and exists (
    select 1 from public.recruitment_applications
    where organization_id = v_job.organization_id
      and job_id = v_job.id
      and lower(candidate_email) = v_email
      and archived_at is null
      and stage not in ('rejected', 'withdrawn')
  ) then
    raise exception 'DUPLICATE_APPLICATION: An application for this position has already been recorded.' using errcode = '23505';
  end if;

  v_receipt := 'PLX-APP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  v_display_label := coalesce(v_name, v_receipt);

  insert into public.recruitment_applications (
    organization_id,
    job_id,
    job_title_snapshot,
    department_snapshot,
    candidate_name,
    candidate_email,
    phone_raw,
    phone_e164,
    whatsapp_opt_in,
    email_opt_in,
    communication_preference,
    portfolio_url,
    motivation,
    cv_notes,
    cv_storage_path,
    cv_filename,
    cv_mime_type,
    cv_size_bytes,
    source,
    stage,
    rating_max,
    receipt_code,
    idempotency_key,
    payload_hash,
    reconciliation_status,
    submitted_at,
    form_version,
    answers_json,
    answers_snapshot
  ) values (
    v_job.organization_id,
    v_job.id,
    v_job.title,
    v_job.department,
    v_name,
    v_email,
    nullif(trim(coalesce(p_phone_raw, '')), ''),
    nullif(trim(coalesce(p_phone_e164, '')), ''),
    coalesce(p_whatsapp_opt_in, true),
    coalesce(p_email_opt_in, v_email is not null),
    v_comm,
    nullif(trim(coalesce(p_portfolio, '')), ''),
    nullif(trim(coalesce(p_motivation, '')), ''),
    nullif(trim(coalesce(p_motivation, '')), ''),
    nullif(trim(coalesce(p_cv_path, '')), ''),
    nullif(trim(coalesce(p_cv_filename, '')), ''),
    nullif(trim(coalesce(p_cv_mime, '')), ''),
    p_cv_size,
    coalesce(nullif(trim(p_source), ''), 'careers_web'),
    'new',
    coalesce(v_job.rating_scale_max, 5),
    v_receipt,
    v_idem,
    nullif(trim(coalesce(p_payload_hash, '')), ''),
    'matched',
    now(),
    v_job.application_form_version,
    coalesce(p_answers_json, '{}'::jsonb),
    coalesce(p_answers_snapshot, '[]'::jsonb)
  )
  returning id into v_app_id;

  insert into public.recruitment_application_events (
    organization_id, application_id, event_type, to_stage, summary, metadata
  ) values (
    v_job.organization_id,
    v_app_id,
    'submitted',
    'new',
    'Application submitted for ' || v_job.title || ' (' || v_display_label || ')',
    jsonb_build_object(
      'job_id', v_job.id,
      'receipt_code', v_receipt,
      'form_version', v_job.application_form_version,
      'source', coalesce(nullif(trim(p_source), ''), 'careers_web'),
      'has_cv', p_cv_path is not null,
      'has_email', v_email is not null
    )
  );

  -- Queue applicant acknowledgement ONLY when an actual applicant email was supplied
  if v_email is not null then
    insert into public.recruitment_communications (
      organization_id, application_id, channel, template_key, recipient, subject, body, status, idempotency_key
    ) values (
      v_job.organization_id,
      v_app_id,
      'email',
      'applicant_acknowledgement',
      v_email,
      'Application Received — ' || v_job.title,
      'Thank you for applying for ' || v_job.title || ' at PROLX LTD. Reference: ' || v_receipt,
      'queued',
      'ack:' || v_app_id::text
    );
  end if;

  -- Always queue one scoped HR notification intent
  insert into public.recruitment_communications (
    organization_id, application_id, channel, template_key, recipient, subject, body, status, idempotency_key
  ) values (
    v_job.organization_id,
    v_app_id,
    'email',
    'hr_new_application_alert',
    'hr-notification',
    'New Application — ' || v_job.title,
    'A new application (' || v_display_label || ') was submitted for ' || v_job.title || '. Reference: ' || v_receipt,
    'queued',
    'hr-alert:' || v_app_id::text
  );

  return jsonb_build_object(
    'application_id', v_app_id,
    'receipt_code', v_receipt,
    'organization_id', v_job.organization_id,
    'job_id', v_job.id,
    'job_title', v_job.title,
    'form_version', v_job.application_form_version,
    'has_email', v_email is not null,
    'replayed', false
  );
end;
$$;

revoke all on function public.prolx_submit_career_application_v51(
  uuid, text, text, text, text, text, text, text, boolean, boolean, text, text, text, integer, text, text, text, integer, jsonb, jsonb
) from public;
grant execute on function public.prolx_submit_career_application_v51(
  uuid, text, text, text, text, text, text, text, boolean, boolean, text, text, text, integer, text, text, text, integer, jsonb, jsonb
) to anon, authenticated;

commit;
