-- Prolx V4 Recruitment, ATS, Live Interview Scorecards, Communications & Legacy Recovery
-- Reviewed migration file: run in local/staging first; do NOT run against production without owner approval.

begin;

-- 1. Extend career_jobs for multi-tenant isolation, vacancy lifecycle, and scorecard config
alter table public.career_jobs
  add column if not exists organization_id uuid references public.organizations(id),
  add column if not exists compensation_type text default 'negotiable',
  add column if not exists workplace_type text default 'on_site',
  add column if not exists responsibilities text,
  add column if not exists application_deadline timestamptz,
  add column if not exists hiring_owner_id uuid references public.profiles(id) on delete set null,
  add column if not exists archived_at timestamptz,
  add column if not exists rating_scale_max smallint not null default 5,
  add column if not exists scorecard_criteria jsonb not null default '[]'::jsonb,
  add column if not exists updated_at timestamptz not null default now();

update public.career_jobs
set organization_id = (select id from public.organizations where slug = 'prolx' limit 1)
where organization_id is null;

alter table public.career_jobs
  alter column organization_id set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'career_jobs_rating_scale_max_check'
  ) then
    alter table public.career_jobs
      add constraint career_jobs_rating_scale_max_check check (rating_scale_max in (5, 6));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'career_jobs_compensation_type_check'
  ) then
    alter table public.career_jobs
      add constraint career_jobs_compensation_type_check check (compensation_type in ('paid', 'unpaid', 'stipend', 'negotiable'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'career_jobs_workplace_type_check'
  ) then
    alter table public.career_jobs
      add constraint career_jobs_workplace_type_check check (workplace_type in ('on_site', 'hybrid', 'remote'));
  end if;
end $$;

create index if not exists career_jobs_org_status_idx
  on public.career_jobs (organization_id, status, archived_at, created_at desc);

-- Tighten public read policy on career_jobs so only active, open, non-expired openings are publicly visible
drop policy if exists "career_jobs_select_public" on public.career_jobs;
create policy "career_jobs_select_public" on public.career_jobs
  for select
  using (
    (status = 'Open' and archived_at is null and (application_deadline is null or application_deadline > now()))
    or public.prolx_can('executive', organization_id)
    or public.prolx_can('hr', organization_id)
  );

-- 2. Extend recruitment_applications with canonical V4 fields, idempotency, CV metadata, and legacy linkage
alter table public.recruitment_applications
  add column if not exists job_title_snapshot text,
  add column if not exists department_snapshot text,
  add column if not exists phone_raw text,
  add column if not exists phone_e164 text,
  add column if not exists whatsapp_opt_in boolean not null default true,
  add column if not exists email_opt_in boolean not null default true,
  add column if not exists communication_preference text not null default 'either',
  add column if not exists motivation text,
  add column if not exists cv_storage_path text,
  add column if not exists cv_filename text,
  add column if not exists cv_mime_type text,
  add column if not exists cv_size_bytes integer,
  add column if not exists source text not null default 'careers_web',
  add column if not exists receipt_code text,
  add column if not exists idempotency_key text,
  add column if not exists payload_hash text,
  add column if not exists legacy_contact_id uuid references public.contacts(id) on delete set null,
  add column if not exists submitted_at timestamptz not null default now(),
  add column if not exists rating_max smallint not null default 5,
  add column if not exists reviewer_id uuid references public.profiles(id) on delete set null,
  add column if not exists last_stage_changed_by uuid references public.profiles(id) on delete set null,
  add column if not exists last_stage_changed_at timestamptz,
  add column if not exists reconciliation_status text not null default 'matched',
  add column if not exists archived_at timestamptz;

-- Backfill submitted_at and receipt_code for pre-existing rows without altering decisions or notes
update public.recruitment_applications
set submitted_at = coalesce(submitted_at, created_at),
    receipt_code = coalesce(receipt_code, 'PLX-APP-' || upper(substr(replace(id::text, '-', ''), 1, 8))),
    reconciliation_status = case when job_id is null then 'needs_matching' else 'matched' end
where receipt_code is null or (job_id is null and reconciliation_status = 'matched');

-- Update stage and rating check constraints to support V4 stages + legacy stage compatibility
do $$
declare
  c_name text;
begin
  for c_name in
    select conname from pg_constraint
    where conrelid = 'public.recruitment_applications'::regclass
      and contype = 'c'
      and (pg_get_constraintdef(oid) ilike '%stage%' or pg_get_constraintdef(oid) ilike '%rating%')
  loop
    execute format('alter table public.recruitment_applications drop constraint if exists %I', c_name);
  end loop;
end $$;

alter table public.recruitment_applications
  alter column stage set default 'new',
  add constraint recruitment_applications_stage_v4_check check (
    stage in (
      'new', 'reviewing', 'shortlisted', 'interview_scheduled', 'interviewed',
      'offer', 'hired', 'on_hold', 'rejected', 'withdrawn',
      'applied', 'screening', 'interview', 'evaluation'
    )
  ),
  add constraint recruitment_applications_rating_v4_check check (
    rating_max in (5, 6) and (rating is null or (rating >= 1 and rating <= rating_max))
  ),
  add constraint recruitment_applications_comm_pref_check check (
    communication_preference in ('email', 'whatsapp', 'either')
  ),
  add constraint recruitment_applications_recon_status_check check (
    reconciliation_status in ('matched', 'needs_matching', 'reconciled', 'unmatched')
  );

create unique index if not exists recruitment_app_idempotency_uniq
  on public.recruitment_applications (organization_id, job_id, idempotency_key)
  where idempotency_key is not null;

create unique index if not exists recruitment_app_receipt_uniq
  on public.recruitment_applications (receipt_code)
  where receipt_code is not null;

create unique index if not exists recruitment_app_legacy_contact_uniq
  on public.recruitment_applications (legacy_contact_id)
  where legacy_contact_id is not null;

create unique index if not exists recruitment_app_active_opening_email_uniq
  on public.recruitment_applications (organization_id, job_id, lower(candidate_email))
  where job_id is not null and archived_at is null and stage not in ('rejected', 'withdrawn');

create index if not exists recruitment_app_job_stage_idx
  on public.recruitment_applications (organization_id, job_id, stage, submitted_at desc);

-- 3. Recruitment Audit Events (append-only timeline)
create table if not exists public.recruitment_application_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  application_id uuid not null references public.recruitment_applications(id) on delete cascade,
  event_type text not null check (length(trim(event_type)) between 1 and 80),
  from_stage text,
  to_stage text,
  actor_id uuid references public.profiles(id) on delete set null,
  summary text not null check (length(trim(summary)) between 1 and 500),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists recruitment_events_app_idx
  on public.recruitment_application_events (organization_id, application_id, created_at desc);

-- 4. Assigned Interviewers (scoped access for non-HR/non-Executive interviewers)
create table if not exists public.recruitment_interviewers (
  application_id uuid not null references public.recruitment_applications(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  can_view_notes boolean not null default true,
  assigned_by uuid references public.profiles(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (application_id, profile_id)
);
create index if not exists recruitment_interviewers_profile_idx
  on public.recruitment_interviewers (organization_id, profile_id);

-- 5. Scheduled Interviews
create table if not exists public.recruitment_interviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  application_id uuid not null references public.recruitment_applications(id) on delete cascade,
  round_number smallint not null default 1 check (round_number between 1 and 10),
  round_label text not null default 'Round 1' check (length(trim(round_label)) between 1 and 120),
  interviewer_id uuid references public.profiles(id) on delete set null,
  scheduled_start timestamptz not null,
  scheduled_end timestamptz not null,
  timezone text not null default 'Asia/Karachi',
  duration_minutes smallint not null default 30 check (duration_minutes between 10 and 480),
  mode text not null default 'video' check (mode in ('in_person', 'video', 'phone')),
  location_or_link text check (length(location_or_link) <= 500),
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'rescheduled', 'cancelled', 'missed')),
  notes text check (length(notes) <= 2000),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (scheduled_end > scheduled_start)
);
create index if not exists recruitment_interviews_org_time_idx
  on public.recruitment_interviews (organization_id, scheduled_start desc);
create index if not exists recruitment_interviews_interviewer_idx
  on public.recruitment_interviews (organization_id, interviewer_id, scheduled_start, scheduled_end)
  where status in ('scheduled', 'rescheduled');

-- 6. Live Interview Scorecards (separate per interviewer & round, optimistic concurrency via version)
create table if not exists public.recruitment_scorecards (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  application_id uuid not null references public.recruitment_applications(id) on delete cascade,
  interview_id uuid references public.recruitment_interviews(id) on delete set null,
  round_number smallint not null default 1 check (round_number between 1 and 10),
  interviewer_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  score_value smallint,
  score_max smallint not null default 5 check (score_max in (5, 6)),
  recommendation text check (recommendation is null or recommendation in ('hire', 'hold', 'next_round', 'do_not_hire')),
  criteria_scores jsonb not null default '[]'::jsonb,
  responsibilities_discussed text check (length(responsibilities_discussed) <= 4000),
  evidence_from_answers text check (length(evidence_from_answers) <= 4000),
  strengths text check (length(strengths) <= 2000),
  skill_gaps text check (length(skill_gaps) <= 2000),
  availability text check (length(availability) <= 500),
  proposed_duties text check (length(proposed_duties) <= 2000),
  follow_up_question text check (length(follow_up_question) <= 1000),
  next_action text check (length(next_action) <= 500),
  follow_up_date date,
  private_notes text check (length(private_notes) <= 6000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (score_value is null or (score_value >= 1 and score_value <= score_max)),
  unique (application_id, round_number, interviewer_id)
);
create index if not exists recruitment_scorecards_app_idx
  on public.recruitment_scorecards (organization_id, application_id, round_number);

-- 7. Recruitment Communications Log (Email & WhatsApp intents, provider status, retries)
create table if not exists public.recruitment_communications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  application_id uuid not null references public.recruitment_applications(id) on delete cascade,
  interview_id uuid references public.recruitment_interviews(id) on delete set null,
  channel text not null check (channel in ('email', 'whatsapp')),
  template_key text not null check (length(trim(template_key)) between 1 and 80),
  recipient text not null check (length(trim(recipient)) between 1 and 254),
  subject text check (length(subject) <= 300),
  body text not null check (length(body) <= 12000),
  status text not null default 'queued' check (status in ('queued', 'accepted', 'delivered', 'failed', 'link_opened', 'fallback_mailto')),
  provider_message_id text,
  error_detail text check (length(error_detail) <= 1000),
  idempotency_key text,
  sent_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists recruitment_comms_idempotency_uniq
  on public.recruitment_communications (organization_id, idempotency_key)
  where idempotency_key is not null;
create index if not exists recruitment_comms_app_idx
  on public.recruitment_communications (organization_id, application_id, created_at desc);

-- 8. Reconciliation Audit Log (reversible, idempotent legacy matching)
create table if not exists public.recruitment_reconciliation_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  source_contact_id uuid references public.contacts(id) on delete set null,
  application_id uuid references public.recruitment_applications(id) on delete set null,
  before_job_id uuid references public.career_jobs(id) on delete set null,
  after_job_id uuid references public.career_jobs(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null check (action in ('matched', 'imported', 'reverted')),
  reason text not null check (length(trim(reason)) between 3 and 500),
  created_at timestamptz not null default now()
);
create index if not exists recruitment_recon_org_idx
  on public.recruitment_reconciliation_logs (organization_id, created_at desc);

-- Lock down all new tables with RLS + revoke direct access
alter table public.recruitment_application_events enable row level security;
alter table public.recruitment_interviewers enable row level security;
alter table public.recruitment_interviews enable row level security;
alter table public.recruitment_scorecards enable row level security;
alter table public.recruitment_communications enable row level security;
alter table public.recruitment_reconciliation_logs enable row level security;

revoke all on
  public.recruitment_application_events,
  public.recruitment_interviewers,
  public.recruitment_interviews,
  public.recruitment_scorecards,
  public.recruitment_communications,
  public.recruitment_reconciliation_logs
from public, anon, authenticated;

-- 9. Private CV storage bucket hardening (only when Supabase storage schema exists)
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('recruitment-cvs', 'recruitment-cvs', false, 5242880, array['application/pdf'])
    on conflict (id) do update
      set public = false,
          file_size_limit = 5242880,
          allowed_mime_types = array['application/pdf'];

    -- Ensure legacy career-applications bucket is also private so CVs cannot be read publicly
    update storage.buckets set public = false where id = 'career-applications';
  end if;
end $$;

-- 10. Helper: check whether current user can access a specific recruitment application
create or replace function public.prolx_can_access_application(p_org uuid, p_workspace text, p_app_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select
    (p_workspace in ('executive', 'hr') and public.prolx_can(p_workspace, p_org))
    or exists (
      select 1 from public.recruitment_interviewers ri
      where ri.organization_id = p_org
        and ri.application_id = p_app_id
        and ri.profile_id = auth.uid()
    );
$$;

-- 11. Atomic V4 Application Submission RPC (prevents close-vs-submit race, enforces idempotency & tenant resolution)
create or replace function public.prolx_submit_career_application_v4(
  p_job_id uuid,
  p_name text,
  p_email text,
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
  p_source text default 'careers_web'
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_job record;
  v_existing record;
  v_app_id uuid;
  v_receipt text;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := trim(coalesce(p_name, ''));
  v_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_comm text := coalesce(nullif(trim(p_comm_pref), ''), 'either');
begin
  if p_job_id is null then
    raise exception 'A valid job opening is required' using errcode = '22023';
  end if;
  if length(v_name) < 2 or length(v_name) > 160 then
    raise exception 'Full name must be between 2 and 160 characters' using errcode = '22023';
  end if;
  if length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'A valid email address is required' using errcode = '22023';
  end if;
  if v_comm not in ('email', 'whatsapp', 'either') then
    v_comm := 'either';
  end if;

  -- Row-level lock on the vacancy prevents a close-versus-submit race
  select id, organization_id, title, department, status, archived_at, application_deadline, rating_scale_max
  into v_job
  from public.career_jobs
  where id = p_job_id
  for update;

  if not found then
    raise exception 'JOB_NOT_FOUND: This position does not exist.' using errcode = 'P0002';
  end if;

  -- Check idempotency replay BEFORE rejecting closed status so a retry of a committed submission returns its receipt
  if v_idem is not null then
    select id, receipt_code, payload_hash into v_existing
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

  -- Enforce per-opening active reapplication policy without leaking existing applicant details
  if exists (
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
    submitted_at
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
    coalesce(p_email_opt_in, true),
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
    now()
  )
  returning id into v_app_id;

  -- Append initial audit event in the same transaction
  insert into public.recruitment_application_events (
    organization_id, application_id, event_type, to_stage, summary, metadata
  ) values (
    v_job.organization_id,
    v_app_id,
    'submitted',
    'new',
    'Application submitted for ' || v_job.title,
    jsonb_build_object(
      'job_id', v_job.id,
      'receipt_code', v_receipt,
      'source', coalesce(nullif(trim(p_source), ''), 'careers_web'),
      'has_cv', p_cv_path is not null
    )
  );

  -- Queue one applicant acknowledgement and one HR notification intent in the same transaction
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
  ), (
    v_job.organization_id,
    v_app_id,
    'email',
    'hr_new_application_alert',
    'hr-notification',
    'New Application — ' || v_job.title,
    'A new candidate applied for ' || v_job.title || '. Reference: ' || v_receipt,
    'queued',
    'hr-alert:' || v_app_id::text
  );

  return jsonb_build_object(
    'application_id', v_app_id,
    'receipt_code', v_receipt,
    'organization_id', v_job.organization_id,
    'job_id', v_job.id,
    'job_title', v_job.title,
    'replayed', false
  );
end;
$$;

revoke all on function public.prolx_submit_career_application_v4(
  uuid, text, text, text, text, text, text, text, boolean, boolean, text, text, text, integer, text, text, text
) from public;
grant execute on function public.prolx_submit_career_application_v4(
  uuid, text, text, text, text, text, text, text, boolean, boolean, text, text, text, integer, text, text, text
) to anon, authenticated;

-- 12. Stage transition RPC with full audit trail (never silently emails applicant)
create or replace function public.prolx_update_application_stage_v4(
  p_org uuid,
  p_workspace text,
  p_app_id uuid,
  p_stage text,
  p_note text default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_before text;
  v_job_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then
    raise exception 'Recruitment stage update denied' using errcode = '42501';
  end if;

  select stage, job_id into v_before, v_job_id
  from public.recruitment_applications
  where id = p_app_id and organization_id = p_org
  for update;

  if not found then
    raise exception 'Application not found in organization scope' using errcode = 'P0002';
  end if;

  update public.recruitment_applications
  set stage = p_stage,
      last_stage_changed_by = auth.uid(),
      last_stage_changed_at = now(),
      updated_at = now()
  where id = p_app_id and organization_id = p_org;

  insert into public.recruitment_application_events (
    organization_id, application_id, event_type, from_stage, to_stage, actor_id, summary, metadata
  ) values (
    p_org,
    p_app_id,
    case when v_before in ('rejected', 'withdrawn', 'hired') and p_stage not in ('rejected', 'withdrawn', 'hired') then 'reopened' else 'stage_changed' end,
    v_before,
    p_stage,
    auth.uid(),
    'Stage moved from ' || coalesce(v_before, 'new') || ' to ' || p_stage,
    jsonb_build_object('note', nullif(trim(coalesce(p_note, '')), ''), 'job_id', v_job_id)
  );

  perform public.prolx_audit(
    p_org, p_workspace, 'update', 'recruitment_application', p_app_id::text,
    jsonb_build_object('from_stage', v_before, 'to_stage', p_stage)
  );

  return jsonb_build_object('ok', true, 'from_stage', v_before, 'to_stage', p_stage);
end;
$$;
revoke all on function public.prolx_update_application_stage_v4(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.prolx_update_application_stage_v4(uuid, text, uuid, text, text) to authenticated;

-- 13. Scorecard Save RPC with Optimistic Concurrency Control (stale edit detection)
create or replace function public.prolx_save_scorecard_v4(
  p_org uuid,
  p_workspace text,
  p_app_id uuid,
  p_interview_id uuid default null,
  p_round_number integer default 1,
  p_status text default 'draft',
  p_score_value integer default null,
  p_score_max integer default 5,
  p_recommendation text default null,
  p_criteria_scores jsonb default '[]'::jsonb,
  p_responsibilities_discussed text default null,
  p_evidence_from_answers text default null,
  p_strengths text default null,
  p_skill_gaps text default null,
  p_availability text default null,
  p_proposed_duties text default null,
  p_follow_up_question text default null,
  p_next_action text default null,
  p_follow_up_date date default null,
  p_private_notes text default null,
  p_expected_version integer default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_existing record;
  v_id uuid;
  v_new_version integer;
  v_actor uuid := auth.uid();
begin
  if not public.prolx_can_access_application(p_org, p_workspace, p_app_id) then
    raise exception 'Unauthorized scorecard access' using errcode = '42501';
  end if;

  if p_score_max not in (5, 6) then
    raise exception 'Invalid score scale' using errcode = '22023';
  end if;
  if p_score_value is not null and (p_score_value < 1 or p_score_value > p_score_max) then
    raise exception 'Score out of bounds for configured scale' using errcode = '22023';
  end if;

  select id, version, score_max into v_existing
  from public.recruitment_scorecards
  where organization_id = p_org
    and application_id = p_app_id
    and round_number = p_round_number
    and interviewer_id = v_actor
  for update;

  if found then
    if p_expected_version is not null and v_existing.version <> p_expected_version then
      raise exception 'STALE_VERSION: Another session updated this scorecard (current version %). Reload before overwriting.', v_existing.version using errcode = '40001';
    end if;

    v_new_version := v_existing.version + 1;
    update public.recruitment_scorecards
    set interview_id = coalesce(p_interview_id, interview_id),
        status = coalesce(p_status, status),
        score_value = p_score_value,
        -- Preserve historical score_max once a scorecard has been created
        score_max = v_existing.score_max,
        recommendation = p_recommendation,
        criteria_scores = coalesce(p_criteria_scores, '[]'::jsonb),
        responsibilities_discussed = p_responsibilities_discussed,
        evidence_from_answers = p_evidence_from_answers,
        strengths = p_strengths,
        skill_gaps = p_skill_gaps,
        availability = p_availability,
        proposed_duties = p_proposed_duties,
        follow_up_question = p_follow_up_question,
        next_action = p_next_action,
        follow_up_date = p_follow_up_date,
        private_notes = p_private_notes,
        version = v_new_version,
        updated_at = now()
    where id = v_existing.id
    returning id into v_id;
  else
    v_new_version := 1;
    insert into public.recruitment_scorecards (
      organization_id, application_id, interview_id, round_number, interviewer_id,
      status, score_value, score_max, recommendation, criteria_scores,
      responsibilities_discussed, evidence_from_answers, strengths, skill_gaps,
      availability, proposed_duties, follow_up_question, next_action, follow_up_date,
      private_notes, version
    ) values (
      p_org, p_app_id, p_interview_id, p_round_number, v_actor,
      coalesce(p_status, 'draft'), p_score_value, p_score_max, p_recommendation, coalesce(p_criteria_scores, '[]'::jsonb),
      p_responsibilities_discussed, p_evidence_from_answers, p_strengths, p_skill_gaps,
      p_availability, p_proposed_duties, p_follow_up_question, p_next_action, p_follow_up_date,
      p_private_notes, 1
    )
    returning id into v_id;
  end if;

  -- Update latest summary rating on application without auto-changing stage or reinterpreting denominator
  if p_score_value is not null then
    update public.recruitment_applications
    set rating = p_score_value,
        rating_max = coalesce(v_existing.score_max, p_score_max),
        reviewer_id = v_actor,
        updated_at = now()
    where id = p_app_id and organization_id = p_org;
  end if;

  return jsonb_build_object(
    'id', v_id,
    'version', v_new_version,
    'score_max', coalesce(v_existing.score_max, p_score_max),
    'saved_at', now()
  );
end;
$$;
revoke all on function public.prolx_save_scorecard_v4(
  uuid, text, uuid, uuid, integer, text, integer, integer, text, jsonb,
  text, text, text, text, text, text, text, text, date, text, integer
) from public, anon, authenticated;
grant execute on function public.prolx_save_scorecard_v4(
  uuid, text, uuid, uuid, integer, text, integer, integer, text, jsonb,
  text, text, text, text, text, text, text, text, date, text, integer
) to authenticated;

-- 14. Schedule Interview RPC with Conflict Detection
create or replace function public.prolx_schedule_interview_v4(
  p_org uuid,
  p_workspace text,
  p_app_id uuid,
  p_interviewer_id uuid,
  p_start timestamptz,
  p_duration_min integer default 30,
  p_timezone text default 'Asia/Karachi',
  p_round_number integer default 1,
  p_round_label text default 'Round 1',
  p_mode text default 'video',
  p_location_or_link text default null,
  p_notes text default null,
  p_interview_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_end timestamptz := p_start + make_interval(mins => p_duration_min);
  v_conflict uuid;
  v_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then
    raise exception 'Interview scheduling denied' using errcode = '42501';
  end if;

  if not exists (select 1 from public.recruitment_applications where id = p_app_id and organization_id = p_org) then
    raise exception 'Application not found in organization' using errcode = 'P0002';
  end if;

  if p_interviewer_id is not null then
    select id into v_conflict
    from public.recruitment_interviews
    where organization_id = p_org
      and interviewer_id = p_interviewer_id
      and status in ('scheduled', 'rescheduled')
      and (p_interview_id is null or id <> p_interview_id)
      and scheduled_start < v_end
      and scheduled_end > p_start
    limit 1;
    if found then
      raise exception 'SCHEDULE_CONFLICT: Selected interviewer already has an overlapping interview.' using errcode = '23P01';
    end if;
  end if;

  if p_interview_id is not null then
    update public.recruitment_interviews
    set interviewer_id = p_interviewer_id,
        scheduled_start = p_start,
        scheduled_end = v_end,
        duration_minutes = p_duration_min,
        timezone = coalesce(nullif(trim(p_timezone), ''), 'Asia/Karachi'),
        round_number = p_round_number,
        round_label = coalesce(nullif(trim(p_round_label), ''), 'Round ' || p_round_number),
        mode = p_mode,
        location_or_link = p_location_or_link,
        notes = p_notes,
        status = 'rescheduled',
        updated_at = now()
    where id = p_interview_id and organization_id = p_org
    returning id into v_id;
  else
    insert into public.recruitment_interviews (
      organization_id, application_id, round_number, round_label, interviewer_id,
      scheduled_start, scheduled_end, timezone, duration_minutes, mode,
      location_or_link, status, notes, created_by
    ) values (
      p_org, p_app_id, p_round_number, coalesce(nullif(trim(p_round_label), ''), 'Round ' || p_round_number),
      p_interviewer_id, p_start, v_end, coalesce(nullif(trim(p_timezone), ''), 'Asia/Karachi'),
      p_duration_min, p_mode, p_location_or_link, 'scheduled', p_notes, auth.uid()
    )
    returning id into v_id;
  end if;

  if p_interviewer_id is not null then
    insert into public.recruitment_interviewers (application_id, organization_id, profile_id, assigned_by)
    values (p_app_id, p_org, p_interviewer_id, auth.uid())
    on conflict (application_id, profile_id) do nothing;
  end if;

  insert into public.recruitment_application_events (
    organization_id, application_id, event_type, actor_id, summary, metadata
  ) values (
    p_org, p_app_id,
    case when p_interview_id is not null then 'interview_rescheduled' else 'interview_scheduled' end,
    auth.uid(),
    (case when p_interview_id is not null then 'Rescheduled ' else 'Scheduled ' end) || coalesce(p_round_label, 'Interview'),
    jsonb_build_object('interview_id', v_id, 'scheduled_start', p_start, 'timezone', p_timezone, 'mode', p_mode)
  );

  return jsonb_build_object('id', v_id, 'scheduled_start', p_start, 'scheduled_end', v_end);
end;
$$;
revoke all on function public.prolx_schedule_interview_v4(
  uuid, text, uuid, uuid, timestamptz, integer, text, integer, text, text, text, text, uuid
) from public, anon, authenticated;
grant execute on function public.prolx_schedule_interview_v4(
  uuid, text, uuid, uuid, timestamptz, integer, text, integer, text, text, text, text, uuid
) to authenticated;

-- 15. Idempotent, Audited Legacy Application Recovery RPC
-- Never deletes contacts, never resets hiring decisions, never overwrites notes, second run creates zero duplicates.
create or replace function public.prolx_reconcile_legacy_application(
  p_org uuid,
  p_workspace text,
  p_target_job_id uuid,
  p_reason text,
  p_application_id uuid default null,
  p_contact_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_job record;
  v_app record;
  v_contact record;
  v_new_app_id uuid;
  v_portfolio text;
  v_receipt text;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace <> 'executive' then
    raise exception 'Only explicitly authorized executive recovery operators may reconcile legacy applications' using errcode = '42501';
  end if;

  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'A reconciliation reason is required' using errcode = '22023';
  end if;

  select id, organization_id, title, department, rating_scale_max into v_job
  from public.career_jobs
  where id = p_target_job_id and organization_id = p_org;
  if not found then
    raise exception 'Target vacancy not found in organization' using errcode = 'P0002';
  end if;

  if p_contact_id is not null then
    select id, name, email, phone, service, message, created_at into v_contact
    from public.contacts
    where id = p_contact_id;
  end if;

  -- Case A: Existing unlinked recruitment_application row
  if p_application_id is not null then
    select * into v_app
    from public.recruitment_applications
    where id = p_application_id and organization_id = p_org
    for update;

    if not found then
      raise exception 'Application not found in organization' using errcode = 'P0002';
    end if;

    -- Idempotent check: already matched to this exact job
    if v_app.job_id = v_job.id and v_app.reconciliation_status = 'reconciled' then
      return jsonb_build_object('action', 'noop', 'application_id', v_app.id, 'created', 0, 'updated', 0);
    end if;

    if v_contact.id is not null and v_app.portfolio_url is null then
      v_portfolio := substring(coalesce(v_contact.message, '') from 'Portfolio / LinkedIn:\s*(https?://[^\s]+)');
    end if;

    update public.recruitment_applications
    set job_id = v_job.id,
        job_title_snapshot = coalesce(job_title_snapshot, v_job.title),
        department_snapshot = coalesce(department_snapshot, v_job.department),
        phone_raw = coalesce(phone_raw, v_contact.phone),
        portfolio_url = coalesce(portfolio_url, v_portfolio),
        legacy_contact_id = coalesce(legacy_contact_id, v_contact.id),
        reconciliation_status = 'reconciled',
        updated_at = now()
    where id = v_app.id;

    insert into public.recruitment_reconciliation_logs (
      organization_id, source_contact_id, application_id, before_job_id, after_job_id, actor_id, action, reason
    ) values (
      p_org, v_contact.id, v_app.id, v_app.job_id, v_job.id, auth.uid(), 'matched', trim(p_reason)
    );

    insert into public.recruitment_application_events (
      organization_id, application_id, event_type, actor_id, summary, metadata
    ) values (
      p_org, v_app.id, 'legacy_reconciled', auth.uid(),
      'Linked legacy application to ' || v_job.title,
      jsonb_build_object('before_job_id', v_app.job_id, 'after_job_id', v_job.id, 'source_contact_id', v_contact.id, 'reason', trim(p_reason))
    );

    return jsonb_build_object('action', 'matched', 'application_id', v_app.id, 'created', 0, 'updated', 1);
  end if;

  -- Case B: Contact-only legacy record (no recruitment_applications row yet)
  if v_contact.id is null then
    raise exception 'Either application_id or contact_id must be provided' using errcode = '22023';
  end if;

  -- Idempotent check: already imported from this contact
  select id into v_new_app_id
  from public.recruitment_applications
  where legacy_contact_id = v_contact.id;
  if found then
    return jsonb_build_object('action', 'noop', 'application_id', v_new_app_id, 'created', 0, 'updated', 0);
  end if;

  v_portfolio := substring(coalesce(v_contact.message, '') from 'Portfolio / LinkedIn:\s*(https?://[^\s]+)');
  v_receipt := 'PLX-REC-' || upper(substr(replace(v_contact.id::text, '-', ''), 1, 8));

  insert into public.recruitment_applications (
    organization_id, job_id, job_title_snapshot, department_snapshot,
    candidate_name, candidate_email, phone_raw, portfolio_url,
    motivation, cv_notes, source, stage, rating_max,
    receipt_code, legacy_contact_id, reconciliation_status, submitted_at, created_at
  ) values (
    p_org, v_job.id, v_job.title, v_job.department,
    trim(v_contact.name), lower(trim(v_contact.email)), v_contact.phone, v_portfolio,
    v_contact.message, v_contact.message, 'legacy_contact_recovery', 'new', coalesce(v_job.rating_scale_max, 5),
    v_receipt, v_contact.id, 'reconciled', v_contact.created_at, v_contact.created_at
  )
  returning id into v_new_app_id;

  insert into public.recruitment_reconciliation_logs (
    organization_id, source_contact_id, application_id, before_job_id, after_job_id, actor_id, action, reason
  ) values (
    p_org, v_contact.id, v_new_app_id, null, v_job.id, auth.uid(), 'imported', trim(p_reason)
  );

  insert into public.recruitment_application_events (
    organization_id, application_id, event_type, to_stage, actor_id, summary, metadata
  ) values (
    p_org, v_new_app_id, 'legacy_imported', 'new', auth.uid(),
    'Recovered legacy contact into ' || v_job.title,
    jsonb_build_object('source_contact_id', v_contact.id, 'original_submitted_at', v_contact.created_at, 'reason', trim(p_reason))
  );

  return jsonb_build_object('action', 'imported', 'application_id', v_new_app_id, 'created', 1, 'updated', 0);
end;
$$;
revoke all on function public.prolx_reconcile_legacy_application(uuid, text, uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.prolx_reconcile_legacy_application(uuid, text, uuid, text, uuid, uuid) to authenticated;

commit;
