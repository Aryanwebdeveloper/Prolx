begin;

-- 1. Offices & Geofences
create table if not exists public.offices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  name text not null check (length(trim(name)) between 1 and 120),
  address text check (length(address) <= 400),
  latitude numeric(9,6),
  longitude numeric(9,6),
  entry_radius_m integer not null default 150 check (entry_radius_m between 25 and 1000),
  exit_radius_m integer not null default 200 check (exit_radius_m between 50 and 1500),
  gps_accuracy_m integer not null default 50 check (gps_accuracy_m between 10 and 500),
  timezone text not null default 'Asia/Karachi',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists offices_org_idx on public.offices (organization_id, active, name);

-- 2. Teams & Memberships
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  department_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 120),
  lead_id uuid references public.profiles on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (organization_id, department_id) references public.departments (organization_id, id)
);
create unique index if not exists teams_name_idx on public.teams (organization_id, department_id, lower(trim(name))) where archived_at is null;

create table if not exists public.team_memberships (
  team_id uuid not null references public.teams on delete cascade,
  profile_id uuid not null references public.employees (profile_id) on delete cascade,
  role_in_team text not null default 'member' check (role_in_team in ('lead', 'member')),
  joined_at timestamptz not null default now(),
  primary key (team_id, profile_id)
);

-- 3. Extend employees with org hierarchy & employment metadata
alter table public.employees
  add column if not exists office_id uuid references public.offices on delete set null,
  add column if not exists manager_id uuid references public.profiles on delete set null,
  add column if not exists employment_type text not null default 'full_time' check (employment_type in ('full_time', 'part_time', 'intern', 'contractor', 'remote')),
  add column if not exists joining_date date,
  add column if not exists probation_ends_on date,
  add column if not exists employment_status text not null default 'active' check (employment_status in ('active', 'probation', 'notice', 'offboarded'));

-- 4. Work Schedules, Holidays, Company Events
create table if not exists public.work_schedules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  name text not null check (length(trim(name)) between 1 and 120),
  working_days integer[] not null default array[1,2,3,4,5],
  start_time time not null default '09:00',
  end_time time not null default '18:00',
  grace_minutes integer not null default 15 check (grace_minutes between 0 and 120),
  schedule_type text not null default 'fixed' check (schedule_type in ('fixed', 'flexible', 'remote', 'shift')),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  title text not null check (length(trim(title)) between 1 and 160),
  holiday_type text not null default 'company' check (holiday_type in ('public', 'national', 'religious', 'company', 'office_closure')),
  starts_on date not null,
  ends_on date not null,
  is_half_day boolean not null default false,
  is_paid boolean not null default true,
  office_id uuid references public.offices on delete set null,
  department_id uuid,
  description text check (length(description) <= 1000),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists holidays_org_dates_idx on public.holidays (organization_id, starts_on, ends_on);

create table if not exists public.company_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  title text not null check (length(trim(title)) between 1 and 160),
  event_type text not null default 'meeting' check (event_type in ('meeting', 'training', 'seminar', 'celebration', 'emergency')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  attendance_impact text not null default 'normal_work' check (attendance_impact in ('none', 'normal_work', 'mandatory', 'optional', 'offsite')),
  location text check (length(location) <= 200),
  description text check (length(description) <= 1000),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at >= starts_at)
);

-- 5. Attendance Corrections
create table if not exists public.attendance_corrections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  profile_id uuid not null references public.employees (profile_id) on delete restrict,
  attendance_id uuid references public.attendance on delete set null,
  business_date date not null,
  proposed_check_in timestamptz,
  proposed_check_out timestamptz,
  reason text not null check (length(trim(reason)) between 3 and 1000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles on delete set null,
  reviewed_at timestamptz,
  review_note text check (length(review_note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists attendance_corrections_org_idx on public.attendance_corrections (organization_id, status, created_at desc);

-- 6. Recruitment / ATS
create table if not exists public.recruitment_applications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  job_id uuid references public.career_jobs on delete set null,
  candidate_name text not null check (length(trim(candidate_name)) between 1 and 160),
  candidate_email text not null check (length(candidate_email) <= 254 and candidate_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  portfolio_url text check (length(portfolio_url) <= 500),
  cv_notes text check (length(cv_notes) <= 4000),
  stage text not null default 'applied' check (stage in ('applied', 'screening', 'shortlisted', 'interview', 'evaluation', 'offer', 'hired', 'rejected')),
  rating integer check (rating between 1 and 5),
  interview_notes text check (length(interview_notes) <= 2000),
  assigned_to uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists recruitment_org_stage_idx on public.recruitment_applications (organization_id, stage, created_at desc);

-- 7. Onboarding & Offboarding
create table if not exists public.onboarding_checklists (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  profile_id uuid not null references public.employees (profile_id) on delete cascade,
  item_title text not null check (length(trim(item_title)) between 1 and 200),
  category text not null default 'general' check (category in ('account', 'documents', 'policy', 'department', 'equipment', 'general')),
  completed boolean not null default false,
  completed_at timestamptz,
  assigned_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.offboarding_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  profile_id uuid not null references public.employees (profile_id) on delete restrict,
  resignation_date date not null,
  last_working_day date not null,
  clearance_status text not null default 'pending' check (clearance_status in ('pending', 'in_progress', 'cleared')),
  assets_returned boolean not null default false,
  settlement_status text not null default 'pending' check (settlement_status in ('pending', 'approved', 'paid')),
  notes text check (length(notes) <= 2000),
  initiated_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (last_working_day >= resignation_date)
);

-- 8. Office Assets
create table if not exists public.office_assets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  asset_tag text not null check (length(trim(asset_tag)) between 1 and 60),
  name text not null check (length(trim(name)) between 1 and 160),
  category text not null default 'hardware' check (category in ('hardware', 'furniture', 'access_card', 'software', 'other')),
  assigned_to uuid references public.employees (profile_id) on delete set null,
  office_id uuid references public.offices on delete set null,
  status text not null default 'available' check (status in ('available', 'assigned', 'maintenance', 'retired')),
  assigned_at timestamptz,
  notes text check (length(notes) <= 500),
  created_at timestamptz not null default now()
);
create unique index if not exists office_assets_tag_idx on public.office_assets (organization_id, lower(trim(asset_tag)));

-- Enable RLS and lock direct table access
alter table public.offices enable row level security;
alter table public.teams enable row level security;
alter table public.team_memberships enable row level security;
alter table public.work_schedules enable row level security;
alter table public.holidays enable row level security;
alter table public.company_events enable row level security;
alter table public.attendance_corrections enable row level security;
alter table public.recruitment_applications enable row level security;
alter table public.onboarding_checklists enable row level security;
alter table public.offboarding_records enable row level security;
alter table public.office_assets enable row level security;

revoke all on public.offices, public.teams, public.team_memberships, public.work_schedules,
  public.holidays, public.company_events, public.attendance_corrections, public.recruitment_applications,
  public.onboarding_checklists, public.offboarding_records, public.office_assets from public, anon, authenticated;

-- Allow public career applications to insert into recruitment_applications via RPC
create function public.prolx_submit_career_application(
  p_job_id uuid, p_name text, p_email text, p_portfolio text default null, p_notes text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  org uuid := (select o.id from public.organizations o where o.slug = 'prolx');
  app_id uuid;
begin
  if p_name is null or length(trim(p_name)) < 1 or p_email is null or length(trim(p_email)) < 3 then
    raise exception 'Name and email are required' using errcode = '22023';
  end if;
  insert into public.recruitment_applications (organization_id, job_id, candidate_name, candidate_email, portfolio_url, cv_notes)
  values (org, p_job_id, trim(p_name), lower(trim(p_email)), nullif(trim(coalesce(p_portfolio, '')), ''), nullif(trim(coalesce(p_notes, '')), ''))
  returning id into app_id;
  return app_id;
end;
$$;
revoke all on function public.prolx_submit_career_application(uuid, text, text, text, text) from public;
grant execute on function public.prolx_submit_career_application(uuid, text, text, text, text) to anon, authenticated;

-- Offices RPCs
create function public.prolx_offices(p_org uuid, p_workspace text)
returns table (id uuid, name text, address text, latitude numeric, longitude numeric, entry_radius_m integer, exit_radius_m integer, active boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query select o.id, o.name, o.address, o.latitude, o.longitude, o.entry_radius_m, o.exit_radius_m, o.active
    from public.offices o where o.organization_id = p_org order by o.name;
end;
$$;
revoke all on function public.prolx_offices(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_offices(uuid, text) to authenticated;

create function public.prolx_save_office(
  p_org uuid, p_workspace text, p_name text, p_address text default null,
  p_lat numeric default null, p_lng numeric default null, p_entry_radius integer default 150, p_exit_radius integer default 200
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then raise exception 'Office configuration denied' using errcode = '42501'; end if;
  insert into public.offices (organization_id, name, address, latitude, longitude, entry_radius_m, exit_radius_m)
  values (p_org, trim(p_name), nullif(trim(coalesce(p_address, '')), ''), p_lat, p_lng, coalesce(p_entry_radius, 150), coalesce(p_exit_radius, 200))
  returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'office', result_id::text, jsonb_build_object('name', trim(p_name)));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_office(uuid, text, text, text, numeric, numeric, integer, integer) from public, anon, authenticated;
grant execute on function public.prolx_save_office(uuid, text, text, text, numeric, numeric, integer, integer) to authenticated;

-- Teams RPCs
create function public.prolx_teams(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, name text, department_id uuid, department_name text, lead_id uuid, lead_name text, member_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query
    select t.id, t.name, t.department_id, d.name, t.lead_id, p.full_name,
      (select count(*) from public.team_memberships tm where tm.team_id = t.id)
    from public.teams t
    join public.departments d on d.id = t.department_id
    left join public.profiles p on p.id = t.lead_id
    where t.organization_id = p_org and t.archived_at is null
      and (p_workspace <> 'team' or t.department_id = p_department)
    order by d.name, t.name;
end;
$$;
revoke all on function public.prolx_teams(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_teams(uuid, text, uuid) to authenticated;

create function public.prolx_save_team(p_org uuid, p_workspace text, p_department uuid, p_name text, p_lead uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive', 'management', 'hr') then raise exception 'Team creation denied' using errcode = '42501'; end if;
  insert into public.teams (organization_id, department_id, name, lead_id)
  values (p_org, p_department, trim(p_name), p_lead) returning id into result_id;
  if p_lead is not null and exists (select 1 from public.employees e where e.profile_id = p_lead) then
    insert into public.team_memberships (team_id, profile_id, role_in_team) values (result_id, p_lead, 'lead') on conflict do nothing;
  end if;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'team', result_id::text, jsonb_build_object('name', trim(p_name), 'department_id', p_department));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_team(uuid, text, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_save_team(uuid, text, uuid, text, uuid) to authenticated;

-- Holidays & Schedules RPCs
create function public.prolx_holidays(p_org uuid, p_workspace text)
returns table (id uuid, title text, holiday_type text, starts_on date, ends_on date, is_half_day boolean, is_paid boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query select h.id, h.title, h.holiday_type, h.starts_on, h.ends_on, h.is_half_day, h.is_paid
    from public.holidays h where h.organization_id = p_org order by h.starts_on desc, h.id limit 100;
end;
$$;
revoke all on function public.prolx_holidays(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_holidays(uuid, text) to authenticated;

create function public.prolx_save_holiday(
  p_org uuid, p_workspace text, p_title text, p_type text, p_starts date, p_ends date, p_half boolean default false, p_paid boolean default true
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then raise exception 'Holiday management denied' using errcode = '42501'; end if;
  insert into public.holidays (organization_id, title, holiday_type, starts_on, ends_on, is_half_day, is_paid, created_by)
  values (p_org, trim(p_title), coalesce(p_type, 'company'), p_starts, coalesce(p_ends, p_starts), coalesce(p_half, false), coalesce(p_paid, true), auth.uid())
  returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'holiday', result_id::text, jsonb_build_object('title', trim(p_title), 'starts_on', p_starts));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_holiday(uuid, text, text, text, date, date, boolean, boolean) from public, anon, authenticated;
grant execute on function public.prolx_save_holiday(uuid, text, text, text, date, date, boolean, boolean) to authenticated;

create function public.prolx_work_schedules(p_org uuid, p_workspace text)
returns table (id uuid, name text, working_days integer[], start_time time, end_time time, grace_minutes integer, schedule_type text, is_default boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query select ws.id, ws.name, ws.working_days, ws.start_time, ws.end_time, ws.grace_minutes, ws.schedule_type, ws.is_default
    from public.work_schedules ws where ws.organization_id = p_org order by ws.is_default desc, ws.name;
end;
$$;
revoke all on function public.prolx_work_schedules(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_work_schedules(uuid, text) to authenticated;

create function public.prolx_save_work_schedule(
  p_org uuid, p_workspace text, p_name text, p_days integer[], p_start time, p_end time, p_grace integer, p_type text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then raise exception 'Schedule configuration denied' using errcode = '42501'; end if;
  insert into public.work_schedules (organization_id, name, working_days, start_time, end_time, grace_minutes, schedule_type)
  values (p_org, trim(p_name), coalesce(p_days, array[1,2,3,4,5]), coalesce(p_start, '09:00'::time), coalesce(p_end, '18:00'::time), coalesce(p_grace, 15), coalesce(p_type, 'fixed'))
  returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'work_schedule', result_id::text, jsonb_build_object('name', trim(p_name)));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_work_schedule(uuid, text, text, integer[], time, time, integer, text) from public, anon, authenticated;
grant execute on function public.prolx_save_work_schedule(uuid, text, text, integer[], time, time, integer, text) to authenticated;

-- Attendance Corrections RPCs
create function public.prolx_attendance_corrections(p_org uuid, p_workspace text, p_offset integer default 0)
returns table (id uuid, profile_id uuid, employee text, business_date date, proposed_check_in timestamptz, proposed_check_out timestamptz, reason text, status text, is_own boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query
    select ac.id, ac.profile_id, coalesce(p.full_name, p.email, 'Employee'), ac.business_date, ac.proposed_check_in, ac.proposed_check_out,
      ac.reason, ac.status, ac.profile_id = auth.uid()
    from public.attendance_corrections ac
    join public.profiles p on p.id = ac.profile_id
    where ac.organization_id = p_org
      and (p_workspace in ('executive', 'hr', 'management') or ac.profile_id = auth.uid())
    order by ac.created_at desc, ac.id limit 26 offset greatest(0, p_offset);
end;
$$;
revoke all on function public.prolx_attendance_corrections(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.prolx_attendance_corrections(uuid, text, integer) to authenticated;

create function public.prolx_request_attendance_correction(
  p_org uuid, p_date date, p_check_in timestamptz, p_check_out timestamptz, p_reason text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require('staff', p_org);
  insert into public.attendance_corrections (organization_id, profile_id, business_date, proposed_check_in, proposed_check_out, reason)
  values (p_org, auth.uid(), p_date, p_check_in, p_check_out, trim(p_reason)) returning id into result_id;
  perform public.prolx_audit(p_org, 'staff', 'request', 'attendance_correction', result_id::text, jsonb_build_object('date', p_date));
  return result_id;
end;
$$;
revoke all on function public.prolx_request_attendance_correction(uuid, date, timestamptz, timestamptz, text) from public, anon, authenticated;
grant execute on function public.prolx_request_attendance_correction(uuid, date, timestamptz, timestamptz, text) to authenticated;

create function public.prolx_review_attendance_correction(p_org uuid, p_workspace text, p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare rec public.attendance_corrections;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then raise exception 'Correction review denied' using errcode = '42501'; end if;
  if p_status not in ('approved', 'rejected') then raise exception 'Invalid correction status' using errcode = '22023'; end if;
  select * into rec from public.attendance_corrections where id = p_id and organization_id = p_org for update;
  if not found or rec.status <> 'pending' then raise exception 'Correction request already reviewed' using errcode = '22023'; end if;
  if rec.profile_id = auth.uid() then raise exception 'Cannot approve your own attendance correction' using errcode = '42501'; end if;
  update public.attendance_corrections set status = p_status, reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note where id = p_id;
  if p_status = 'approved' and rec.proposed_check_in is not null then
    insert into public.attendance (user_id, date, check_in, check_out, status, created_by, engine_version, tracking_status, notes)
    values (rec.profile_id, rec.business_date, rec.proposed_check_in, rec.proposed_check_out, 'present', auth.uid(), 2, 'HR Corrected', rec.reason)
    on conflict (user_id, date) do update set
      check_in = coalesce(excluded.check_in, public.attendance.check_in),
      check_out = coalesce(excluded.check_out, public.attendance.check_out),
      tracking_status = 'HR Corrected',
      notes = excluded.notes;
  end if;
  perform public.prolx_audit(p_org, p_workspace, p_status, 'attendance_correction', p_id::text, jsonb_build_object('profile_id', rec.profile_id));
end;
$$;
revoke all on function public.prolx_review_attendance_correction(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.prolx_review_attendance_correction(uuid, text, uuid, text, text) to authenticated;

-- Recruitment ATS RPCs
create function public.prolx_applications(p_org uuid, p_workspace text, p_offset integer default 0)
returns table (id uuid, job_title text, candidate_name text, candidate_email text, portfolio_url text, stage text, rating integer, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then raise exception 'Recruitment access denied' using errcode = '42501'; end if;
  return query
    select ra.id, coalesce(cj.title, 'General application'), ra.candidate_name, ra.candidate_email, ra.portfolio_url, ra.stage, ra.rating, ra.created_at
    from public.recruitment_applications ra
    left join public.career_jobs cj on cj.id = ra.job_id
    where ra.organization_id = p_org
    order by ra.created_at desc, ra.id limit 26 offset greatest(0, p_offset);
end;
$$;
revoke all on function public.prolx_applications(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.prolx_applications(uuid, text, integer) to authenticated;

create function public.prolx_update_application(p_org uuid, p_workspace text, p_id uuid, p_stage text, p_notes text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then raise exception 'Recruitment update denied' using errcode = '42501'; end if;
  update public.recruitment_applications set stage = p_stage, interview_notes = coalesce(p_notes, interview_notes), updated_at = now()
  where id = p_id and organization_id = p_org;
  perform public.prolx_audit(p_org, p_workspace, 'update', 'recruitment_application', p_id::text, jsonb_build_object('stage', p_stage));
end;
$$;
revoke all on function public.prolx_update_application(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.prolx_update_application(uuid, text, uuid, text, text) to authenticated;

-- Onboarding & Offboarding RPCs
create function public.prolx_onboarding_items(p_org uuid, p_workspace text)
returns table (id uuid, profile_id uuid, employee text, item_title text, category text, completed boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query
    select oc.id, oc.profile_id, coalesce(p.full_name, p.email, 'Employee'), oc.item_title, oc.category, oc.completed
    from public.onboarding_checklists oc
    join public.profiles p on p.id = oc.profile_id
    where oc.organization_id = p_org and (p_workspace in ('executive', 'hr') or oc.profile_id = auth.uid())
    order by oc.completed, oc.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_onboarding_items(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_onboarding_items(uuid, text) to authenticated;

create function public.prolx_save_onboarding_item(p_org uuid, p_workspace text, p_profile uuid, p_title text, p_category text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then raise exception 'Onboarding denied' using errcode = '42501'; end if;
  insert into public.onboarding_checklists (organization_id, profile_id, item_title, category, assigned_by)
  values (p_org, p_profile, trim(p_title), coalesce(p_category, 'general'), auth.uid()) returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'onboarding_item', result_id::text, jsonb_build_object('profile_id', p_profile));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_onboarding_item(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.prolx_save_onboarding_item(uuid, text, uuid, text, text) to authenticated;

create function public.prolx_toggle_onboarding_item(p_org uuid, p_workspace text, p_id uuid, p_completed boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  update public.onboarding_checklists set completed = p_completed, completed_at = case when p_completed then now() else null end
  where id = p_id and organization_id = p_org and (p_workspace in ('executive', 'hr') or profile_id = auth.uid());
end;
$$;
revoke all on function public.prolx_toggle_onboarding_item(uuid, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.prolx_toggle_onboarding_item(uuid, text, uuid, boolean) to authenticated;

create function public.prolx_offboarding_records(p_org uuid, p_workspace text)
returns table (id uuid, profile_id uuid, employee text, resignation_date date, last_working_day date, clearance_status text, assets_returned boolean, settlement_status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then raise exception 'Offboarding access denied' using errcode = '42501'; end if;
  return query
    select o.id, o.profile_id, coalesce(p.full_name, p.email, 'Employee'), o.resignation_date, o.last_working_day, o.clearance_status, o.assets_returned, o.settlement_status
    from public.offboarding_records o
    join public.profiles p on p.id = o.profile_id
    where o.organization_id = p_org order by o.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_offboarding_records(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_offboarding_records(uuid, text) to authenticated;

create function public.prolx_save_offboarding(p_org uuid, p_workspace text, p_profile uuid, p_resign date, p_last_day date, p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then raise exception 'Offboarding denied' using errcode = '42501'; end if;
  insert into public.offboarding_records (organization_id, profile_id, resignation_date, last_working_day, notes, initiated_by)
  values (p_org, p_profile, p_resign, p_last_day, p_notes, auth.uid()) returning id into result_id;
  update public.employees set employment_status = 'notice' where profile_id = p_profile and organization_id = p_org;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'offboarding', result_id::text, jsonb_build_object('profile_id', p_profile));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_offboarding(uuid, text, uuid, date, date, text) from public, anon, authenticated;
grant execute on function public.prolx_save_offboarding(uuid, text, uuid, date, date, text) to authenticated;

-- Office Assets RPCs
create function public.prolx_assets(p_org uuid, p_workspace text)
returns table (id uuid, asset_tag text, name text, category text, assigned_to uuid, assignee_name text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query
    select a.id, a.asset_tag, a.name, a.category, a.assigned_to, p.full_name, a.status
    from public.office_assets a
    left join public.profiles p on p.id = a.assigned_to
    where a.organization_id = p_org and (p_workspace in ('executive', 'hr', 'management') or a.assigned_to = auth.uid())
    order by a.asset_tag;
end;
$$;
revoke all on function public.prolx_assets(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_assets(uuid, text) to authenticated;

create function public.prolx_save_asset(p_org uuid, p_workspace text, p_tag text, p_name text, p_category text, p_assignee uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr', 'management') then raise exception 'Asset management denied' using errcode = '42501'; end if;
  insert into public.office_assets (organization_id, asset_tag, name, category, assigned_to, status, assigned_at)
  values (p_org, trim(p_tag), trim(p_name), coalesce(p_category, 'hardware'), p_assignee,
    case when p_assignee is not null then 'assigned' else 'available' end,
    case when p_assignee is not null then now() else null end)
  returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'office_asset', result_id::text, jsonb_build_object('tag', trim(p_tag)));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_asset(uuid, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_save_asset(uuid, text, text, text, text, uuid) to authenticated;

commit;

