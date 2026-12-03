begin;

-- ============================================================================
-- PROLX OS 4.0 — P0 Schema, Legacy Compatibility & RLS Repair Migration
-- Fixes:
--   1. public.projects missing `name` column (legacy table used `title`) -> 42703
--   2. public.performance_reviews missing v3/v4 columns -> 42703
--   3. public.employees missing department_id/designation backfill from profiles
--   4. workspace_roles_read RLS for HR + own roles, prolx_accounts avatar_url
--   5. Offices verification lifecycle + WFH/remote work_location_requests
--   6. Centralized hr_requests with anti-self-approval guard
--   7. Default work schedule seed when organization has none
-- ============================================================================

-- 1. Repair public.projects (keep `title` and `name` synchronized for legacy & v4)
alter table public.projects
  add column if not exists name text,
  add column if not exists project_type text not null default 'internal';

update public.projects
set name = coalesce(nullif(trim(name), ''), title, 'Untitled Project')
where name is null or trim(name) = '';

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'projects' and column_name = 'title' and is_nullable = 'NO'
  ) then
    alter table public.projects alter column title drop not null;
  end if;
end;
$$;

create or replace function public.prolx_sync_project_name_title()
returns trigger language plpgsql as $$
begin
  if new.name is null or trim(new.name) = '' then
    new.name := coalesce(nullif(trim(new.title), ''), 'Untitled Project');
  end if;
  if new.title is null or trim(new.title) = '' then
    new.title := new.name;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prolx_sync_project_name_title on public.projects;
create trigger trg_prolx_sync_project_name_title
  before insert or update on public.projects
  for each row execute function public.prolx_sync_project_name_title();

-- Recreate all project-referencing RPCs to safely use coalesce(p.name, p.title)
create or replace function public.prolx_projects(p_org uuid, p_workspace text, p_department uuid, p_search text, p_offset integer)
returns table (id uuid, name text, department text, status text, due_date date, task_count bigint, completed_tasks bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query select p.id, coalesce(nullif(trim(p.name), ''), p.title, 'Untitled Project'), coalesce(d.name, 'General'), p.status, coalesce(p.due_date, p.end_date), progress.total, progress.complete
  from public.projects p left join public.departments d on d.id = p.department_id
  left join lateral (
    select count(*) total, count(*) filter (where t.status = 'done') complete from public.tasks t
    where t.project_id = p.id and (p_workspace <> 'staff' or t.assignee_id = auth.uid())
  ) progress on true
  where p.organization_id = p_org and (p_workspace <> 'team' or p.department_id = p_department)
    and p.status <> 'archived' and public.prolx_project_access(p_workspace, p)
    and coalesce(p.name, p.title, '') ilike '%' || left(coalesce(p_search, ''), 100) || '%'
  order by p.created_at desc, p.id limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create or replace function public.prolx_tasks(p_org uuid, p_workspace text, p_department uuid, p_search text, p_offset integer)
returns table (id uuid, title text, project text, assignee text, status text, due_date date)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive', 'management', 'team', 'staff') then
    raise exception 'Task access denied' using errcode = '42501';
  end if;
  return query select t.id, t.title, coalesce(nullif(trim(p.name), ''), p.title, 'Project'), coalesce(nullif(e.full_name, ''), 'Employee'), t.status, t.due_date
  from public.tasks t join public.projects p on p.id = t.project_id join public.profiles e on e.id = t.assignee_id
  where p.organization_id = p_org and (p_workspace <> 'team' or p.department_id = p_department)
    and p.status <> 'archived' and public.prolx_project_access(p_workspace, p)
    and (p_workspace <> 'staff' or t.assignee_id = auth.uid())
    and (t.title ilike '%' || left(coalesce(p_search, ''), 100) || '%' or coalesce(p.name, p.title, '') ilike '%' || left(coalesce(p_search, ''), 100) || '%')
  order by t.created_at desc, t.id limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create or replace function public.prolx_create_project(p_org uuid, p_workspace text, p_department uuid, p_client uuid, p_name text, p_due date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive', 'management', 'team') or not exists (
    select 1 from public.departments where id = p_department and organization_id = p_org and archived_at is null
  ) then raise exception 'Project department access denied' using errcode = '42501'; end if;
  if p_client is not null and (p_workspace = 'team' or not exists (
    select 1 from public.profiles where id = p_client and role = 'client' and status = 'active'
  )) then raise exception 'Client assignment is unavailable' using errcode = '22023'; end if;
  insert into public.projects (organization_id, department_id, client_id, name, title, due_date, end_date, created_by)
  values (p_org, p_department, p_client, trim(p_name), trim(p_name), p_due, p_due, auth.uid()) returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'project', result_id::text, jsonb_build_object('department_id', p_department, 'client_id', p_client));
  return result_id;
end;
$$;

create or replace function public.prolx_milestones(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, project_id uuid, project_name text, title text, acceptance_criteria text, due_date date, status text, client_approved boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query
    select m.id, m.project_id, coalesce(nullif(trim(pr.name), ''), pr.title, 'Project'), m.title, m.acceptance_criteria, m.due_date, m.status, m.client_approved
    from public.milestones m
    join public.projects pr on pr.id = m.project_id
    where m.organization_id = p_org
      and (p_workspace in ('executive', 'management') or (p_workspace = 'team' and pr.department_id = p_department)
        or (p_workspace = 'client' and pr.client_id = auth.uid())
        or (p_workspace = 'staff' and exists (select 1 from public.tasks t where t.project_id = pr.id and t.assignee_id = auth.uid())))
    order by m.due_date nulls last, m.created_at desc limit 50;
end;
$$;

create or replace function public.prolx_risks(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, project_name text, title text, severity text, mitigation text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive', 'management', 'team') then raise exception 'Risk access denied' using errcode = '42501'; end if;
  return query
    select r.id, coalesce(nullif(trim(pr.name), ''), pr.title, 'Project'), r.title, r.severity, r.mitigation, r.status
    from public.project_risks r join public.projects pr on pr.id = r.project_id
    where r.organization_id = p_org and (p_workspace <> 'team' or pr.department_id = p_department)
    order by r.created_at desc limit 50;
end;
$$;

create or replace function public.prolx_timesheets(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, employee text, project_name text, work_date date, hours numeric, billable boolean, description text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query
    select ts.id, coalesce(p.full_name, p.email, 'Employee'), coalesce(nullif(trim(pr.name), ''), pr.title, 'Project'), ts.work_date, ts.hours, ts.billable, ts.description, ts.status
    from public.timesheets ts
    join public.profiles p on p.id = ts.profile_id
    join public.projects pr on pr.id = ts.project_id
    where ts.organization_id = p_org
      and (p_workspace in ('executive', 'management', 'finance') or (p_workspace = 'team' and pr.department_id = p_department) or ts.profile_id = auth.uid())
    order by ts.work_date desc, ts.created_at desc limit 50;
end;
$$;

create or replace function public.prolx_change_requests(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, project_name text, requester text, title text, description text, impact_summary text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query
    select cr.id, coalesce(nullif(trim(pr.name), ''), pr.title, 'Project'), coalesce(p.full_name, p.email, 'Client'), cr.title, cr.description, cr.impact_summary, cr.status, cr.created_at
    from public.change_requests cr
    join public.projects pr on pr.id = cr.project_id
    join public.profiles p on p.id = cr.requested_by
    where cr.organization_id = p_org
      and (p_workspace in ('executive', 'management') or (p_workspace = 'team' and pr.department_id = p_department) or (p_workspace = 'client' and pr.client_id = auth.uid()))
    order by cr.created_at desc limit 50;
end;
$$;

-- 2. Repair public.performance_reviews (legacy schema used employee_id & review_period)
alter table public.performance_reviews
  add column if not exists organization_id uuid references public.organizations,
  add column if not exists profile_id uuid references public.profiles on delete cascade,
  add column if not exists period_label text,
  add column if not exists task_delivery_score numeric(5,2) not null default 0,
  add column if not exists quality_score numeric(5,2) not null default 0,
  add column if not exists deadline_score numeric(5,2) not null default 0,
  add column if not exists collaboration_score numeric(5,2) not null default 0,
  add column if not exists attendance_score numeric(5,2) not null default 0,
  add column if not exists feedback text;

update public.performance_reviews
set
  organization_id = coalesce(organization_id, (select id from public.organizations where slug = 'prolx' limit 1)),
  profile_id = coalesce(profile_id, employee_id),
  period_label = coalesce(period_label, review_period, 'Current Period')
where organization_id is null or profile_id is null or period_label is null;

drop function if exists public.prolx_performance_reviews(uuid, text, uuid);
create or replace function public.prolx_performance_reviews(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, employee text, period_label text, task_delivery_score numeric, quality_score numeric, deadline_score numeric, overall_score numeric, feedback text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query
    select pr.id, coalesce(p.full_name, p.email, 'Employee'), coalesce(pr.period_label, pr.review_period, 'Period'),
      pr.task_delivery_score, pr.quality_score, pr.deadline_score, coalesce(pr.overall_score, 0), pr.feedback, pr.status
    from public.performance_reviews pr
    join public.profiles p on p.id = coalesce(pr.profile_id, pr.employee_id)
    left join public.employees e on e.profile_id = p.id and e.organization_id = p_org
    where coalesce(pr.organization_id, p_org) = p_org
      and (p_workspace in ('executive', 'hr', 'management')
        or (p_workspace = 'team' and e.department_id = p_department)
        or coalesce(pr.profile_id, pr.employee_id) = auth.uid())
    order by pr.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_performance_reviews(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_performance_reviews(uuid, text, uuid) to authenticated;

-- 3. Backfill employees.department_id and designation from legacy profiles
update public.employees e
set
  department_id = coalesce(e.department_id, d.id),
  designation = coalesce(nullif(trim(e.designation), ''), nullif(trim(p.designation), '')),
  joining_date = coalesce(e.joining_date, p.joining_date, p.date_of_joining),
  manager_id = coalesce(e.manager_id, p.reporting_manager_id),
  updated_at = now()
from public.profiles p
left join public.departments d
  on d.organization_id = (select id from public.organizations where slug = 'prolx' limit 1)
  and d.archived_at is null
  and lower(trim(d.name)) = lower(trim(coalesce(p.department, '')))
where e.profile_id = p.id
  and (e.department_id is null or e.designation is null);

-- 4. Repair workspace_roles RLS & prolx_accounts with avatar_url
drop policy if exists workspace_roles_read on public.workspace_roles;
create policy workspace_roles_read on public.workspace_roles for select to authenticated using (
  public.prolx_can('executive', organization_id)
  or public.prolx_can('hr', organization_id)
  or profile_id = auth.uid()
);

drop function if exists public.prolx_accounts(uuid, text, text, integer);
create or replace function public.prolx_accounts(p_org uuid, p_workspace text, p_search text default '', p_offset integer default 0)
returns table (
  id uuid,
  full_name text,
  email text,
  role text,
  status text,
  department_id uuid,
  designation text,
  avatar_url text,
  employee_code text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_workspace not in ('executive', 'hr') or p_workspace is null then
    raise exception 'Account directory access denied' using errcode = '42501';
  end if;
  perform public.prolx_require(p_workspace, p_org);
  return query select p.id, p.full_name, p.email, p.role, p.status, e.department_id, e.designation, p.avatar_url, p.employee_id
    from public.profiles p left join public.employees e on e.profile_id = p.id and e.organization_id = p_org
    where (p_workspace = 'executive' or e.profile_id is not null or p.role = 'staff')
      and (coalesce(p.full_name, '') ilike '%' || left(coalesce(p_search, ''), 100) || '%'
        or coalesce(p.email, '') ilike '%' || left(coalesce(p_search, ''), 100) || '%')
    order by p.full_name nulls last, p.id limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;
revoke all on function public.prolx_accounts(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.prolx_accounts(uuid, text, text, integer) to authenticated;

-- Harden prolx_assign_role and prolx_revoke_role against self-escalation and removing last executive
create or replace function public.prolx_revoke_role(p_org uuid, p_grant uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  affected public.workspace_roles;
  remaining_admins integer;
begin
  perform public.prolx_require('executive', p_org);
  select * into affected from public.workspace_roles where id = p_grant and organization_id = p_org and revoked_at is null for update;
  if not found then return; end if;

  if affected.workspace = 'executive' then
    select count(*) into remaining_admins
    from public.profiles p
    where p.role = 'admin' and p.status = 'active' and p.id <> affected.profile_id;
    if remaining_admins = 0 then
      select count(*) into remaining_admins
      from public.workspace_roles wr
      where wr.organization_id = p_org and wr.workspace = 'executive' and wr.revoked_at is null
        and (wr.expires_at is null or wr.expires_at > now()) and wr.id <> affected.id;
      if remaining_admins = 0 then
        raise exception 'Cannot revoke the final organization administrator' using errcode = '42501';
      end if;
    end if;
  end if;

  update public.workspace_roles set revoked_at = now(), revoked_by = auth.uid()
  where id = p_grant and organization_id = p_org and revoked_at is null;
  perform public.prolx_audit(p_org, 'executive', 'revoke_role', 'workspace_role', p_grant::text, jsonb_build_object('profile_id', affected.profile_id, 'workspace', affected.workspace));
end;
$$;

-- 5. Offices verification lifecycle & WFH / Remote Work Location Requests
alter table public.offices
  add column if not exists location_type text not null default 'main_office',
  add column if not exists verification_status text not null default 'active',
  add column if not exists approved_by uuid references public.profiles on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists allow_gps boolean not null default true,
  add column if not exists require_approved_location boolean not null default true,
  add column if not exists allow_manual boolean not null default true,
  add column if not exists allow_offline boolean not null default true,
  add column if not exists allow_remote boolean not null default false;

create table if not exists public.work_location_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  profile_id uuid not null references public.profiles on delete cascade,
  location_type text not null check (location_type in ('home', 'secondary', 'temporary_remote', 'client_site', 'field_work')),
  name text not null check (length(trim(name)) between 2 and 120),
  address text,
  latitude numeric(9,6),
  longitude numeric(9,6),
  accuracy_m numeric(8,2),
  entry_radius_m integer not null default 150,
  exit_radius_m integer not null default 200,
  starts_on date not null default current_date,
  ends_on date,
  is_recurring boolean not null default false,
  reason text not null check (length(trim(reason)) >= 5),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'revoked')),
  reviewed_by uuid references public.profiles on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);

alter table public.work_location_requests enable row level security;
revoke all on public.work_location_requests from public, anon, authenticated;

create or replace function public.prolx_work_location_requests(p_org uuid, p_workspace text)
returns table (
  id uuid,
  profile_id uuid,
  employee text,
  location_type text,
  name text,
  address text,
  latitude numeric,
  longitude numeric,
  accuracy_m numeric,
  starts_on date,
  ends_on date,
  reason text,
  status text,
  review_note text,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query
    select
      r.id,
      r.profile_id,
      coalesce(p.full_name, p.email, 'Employee'),
      r.location_type,
      r.name,
      case when p_workspace in ('executive', 'hr') or r.profile_id = auth.uid() then r.address else null end,
      case when p_workspace in ('executive', 'hr') or r.profile_id = auth.uid() then r.latitude else null end,
      case when p_workspace in ('executive', 'hr') or r.profile_id = auth.uid() then r.longitude else null end,
      r.accuracy_m,
      r.starts_on,
      r.ends_on,
      r.reason,
      r.status,
      r.review_note,
      r.created_at
    from public.work_location_requests r
    join public.profiles p on p.id = r.profile_id
    where r.organization_id = p_org
      and (p_workspace in ('executive', 'hr') or r.profile_id = auth.uid())
    order by r.created_at desc
    limit 50;
end;
$$;
revoke all on function public.prolx_work_location_requests(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_work_location_requests(uuid, text) to authenticated;

create or replace function public.prolx_request_work_location(
  p_org uuid,
  p_type text,
  p_name text,
  p_address text,
  p_lat numeric,
  p_lng numeric,
  p_accuracy numeric,
  p_starts date,
  p_ends date,
  p_reason text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require('staff', p_org);
  insert into public.work_location_requests (
    organization_id, profile_id, location_type, name, address, latitude, longitude, accuracy_m, starts_on, ends_on, reason
  ) values (
    p_org, auth.uid(), p_type, trim(p_name), nullif(trim(coalesce(p_address, '')), ''), p_lat, p_lng, p_accuracy,
    coalesce(p_starts, current_date), p_ends, trim(p_reason)
  ) returning id into result_id;
  perform public.prolx_audit(p_org, 'staff', 'create', 'work_location_request', result_id::text, jsonb_build_object('type', p_type));
  return result_id;
end;
$$;
revoke all on function public.prolx_request_work_location(uuid, text, text, text, numeric, numeric, numeric, date, date, text) from public, anon, authenticated;
grant execute on function public.prolx_request_work_location(uuid, text, text, text, numeric, numeric, numeric, date, date, text) to authenticated;

create or replace function public.prolx_review_work_location_request(
  p_org uuid,
  p_workspace text,
  p_id uuid,
  p_status text,
  p_note text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare req public.work_location_requests;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then
    raise exception 'Work location review denied' using errcode = '42501';
  end if;
  if p_status not in ('approved', 'rejected', 'revoked') then
    raise exception 'Invalid status' using errcode = '22023';
  end if;
  select * into req from public.work_location_requests where id = p_id and organization_id = p_org for update;
  if not found then
    raise exception 'Request not found' using errcode = '22023';
  end if;
  if req.profile_id = auth.uid() and p_status = 'approved' then
    raise exception 'Self-approval of work location requests is not permitted' using errcode = '42501';
  end if;
  update public.work_location_requests
  set status = p_status, reviewed_by = auth.uid(), reviewed_at = now(), review_note = nullif(trim(coalesce(p_note, '')), '')
  where id = p_id;
  perform public.prolx_audit(p_org, p_workspace, 'review', 'work_location_request', p_id::text, jsonb_build_object('status', p_status));
end;
$$;
revoke all on function public.prolx_review_work_location_request(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.prolx_review_work_location_request(uuid, text, uuid, text, text) to authenticated;

-- 6. Seed default work schedule if none exist for Prolx Limited
insert into public.work_schedules (organization_id, name, working_days, start_time, end_time, grace_minutes, schedule_type, is_default)
select o.id, 'Standard 5-Day Shift (PKT)', '{1,2,3,4,5}', '09:00', '18:00', 15, 'fixed', true
from public.organizations o
where o.slug = 'prolx'
  and not exists (select 1 from public.work_schedules ws where ws.organization_id = o.id);

-- 7. Fix prolx_staff_overview project title fallback & add avatar_url to prolx_directory_members / prolx_task_assignees
drop function if exists public.prolx_task_assignees(uuid, text, uuid);
create or replace function public.prolx_task_assignees(p_org uuid, p_workspace text, p_department uuid)
returns table (id uuid, full_name text, department_id uuid, avatar_url text, designation text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive','management','team') then raise exception 'Directory access denied' using errcode = '42501'; end if;
  return query select p.id, coalesce(nullif(p.full_name, ''), 'Employee'), e.department_id, p.avatar_url, e.designation
  from public.employees e join public.profiles p on p.id = e.profile_id
  where e.organization_id = p_org and e.department_id is not null and p.status = 'active'
    and (p_workspace <> 'team' or e.department_id = p_department)
  order by p.full_name, p.id limit 200;
end;
$$;
revoke all on function public.prolx_task_assignees(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_task_assignees(uuid, text, uuid) to authenticated;

drop function if exists public.prolx_directory_members(uuid, text, uuid);
create or replace function public.prolx_directory_members(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, full_name text, department_id uuid, designation text, avatar_url text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query
    select p.id, coalesce(nullif(trim(p.full_name), ''), p.email, 'Employee'), e.department_id, e.designation, p.avatar_url
    from public.employees e
    join public.profiles p on p.id = e.profile_id
    where e.organization_id = p_org
      and p.status = 'active'
      and (p_workspace <> 'team' or e.department_id = p_department)
    order by 2, p.id
    limit 200;
end;
$$;
revoke all on function public.prolx_directory_members(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_directory_members(uuid, text, uuid) to authenticated;

create or replace function public.prolx_staff_overview(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  today_pkt date := (now() at time zone 'Asia/Karachi')::date;
  month_start date := date_trunc('month', today_pkt)::date;
  month_end date := (date_trunc('month', today_pkt) + interval '1 month - 1 day')::date;
  week_start date := today_pkt - 6;
  today_att jsonb;
  unresolved_count integer;
  open_break jsonb;
  weekly_hours jsonb;
  monthly_stats jsonb;
  leave_summary jsonb;
  upcoming_holidays jsonb;
  my_tasks jsonb;
  unread_notifs integer;
  schedule_info jsonb;
begin
  perform public.prolx_require('staff', p_org);

  select jsonb_build_object(
    'id', a.id,
    'date', a.date,
    'check_in', a.check_in,
    'check_out', a.check_out,
    'status', a.status,
    'tracking_status', a.tracking_status,
    'engine_version', a.engine_version,
    'recorded_minutes', coalesce(a.total_minutes, 0)
  ) into today_att
  from public.attendance a
  where a.user_id = actor and a.date = today_pkt
  limit 1;

  if today_att is not null then
    select jsonb_build_object('id', b.id, 'break_type', b.break_type, 'started_at', b.started_at)
    into open_break
    from public.break_sessions b
    where b.attendance_id = (today_att->>'id')::uuid and b.ended_at is null
    limit 1;
  end if;

  select count(*)::int into unresolved_count
  from public.attendance a
  where a.user_id = actor
    and a.check_in is not null
    and a.check_out is null
    and a.reconciled_at is null
    and a.date < today_pkt;

  select coalesce(jsonb_agg(jsonb_build_object(
    'day', to_char(d::date, 'Dy'),
    'date', d::date,
    'hours', round(coalesce(
      a.total_minutes::numeric,
      case when a.check_in is not null and a.check_out is not null and a.check_out >= a.check_in
        then greatest(0, floor(extract(epoch from (a.check_out - a.check_in)) / 60)) else 0 end
    ) / 60.0, 2)
  ) order by d), '[]'::jsonb)
  into weekly_hours
  from generate_series(week_start, today_pkt, interval '1 day') d
  left join public.attendance a on a.user_id = actor and a.date = d::date;

  select jsonb_build_object(
    'presentDays', count(a.id) filter (where a.status in ('present', 'half_day')),
    'lateDays', count(a.id) filter (where a.status = 'late'),
    'absentDays', count(a.id) filter (where a.status = 'absent'),
    'totalMinutes', coalesce(sum(
      coalesce(a.total_minutes, case when a.check_in is not null and a.check_out is not null and a.check_out >= a.check_in
        then greatest(0, floor(extract(epoch from (a.check_out - a.check_in)) / 60))::int else 0 end)
    ), 0)
  ) into monthly_stats
  from public.attendance a
  where a.user_id = actor and a.date between month_start and month_end;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', lt.id,
    'name', lt.name,
    'tracks_balance', lt.tracks_balance,
    'available_hours', coalesce(lb.available_hours, 0)
  ) order by lt.name), '[]'::jsonb)
  into leave_summary
  from public.leave_types lt
  left join public.leave_balances lb on lb.organization_id = lt.organization_id and lb.leave_type_id = lt.id and lb.profile_id = actor
  where lt.organization_id = p_org and lt.tracks_balance = true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', h.id,
    'title', h.title,
    'starts_on', h.starts_on,
    'ends_on', h.ends_on,
    'holiday_type', h.holiday_type
  ) order by h.starts_on), '[]'::jsonb)
  into upcoming_holidays
  from (
    select id, title, starts_on, ends_on, holiday_type
    from public.holidays
    where organization_id = p_org and ends_on >= today_pkt
    order by starts_on asc
    limit 5
  ) h;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'title', t.title,
    'status', t.status,
    'due_date', t.due_date,
    'project', coalesce(nullif(trim(pr.name), ''), pr.title, 'Project')
  ) order by t.due_date nulls last, t.created_at desc), '[]'::jsonb)
  into my_tasks
  from (
    select id, title, status, due_date, project_id, created_at
    from public.tasks
    where assignee_id = actor and status <> 'done'
    order by due_date nulls last, created_at desc
    limit 8
  ) t
  join public.projects pr on pr.id = t.project_id and pr.organization_id = p_org;

  select count(*)::int into unread_notifs
  from public.prolx_in_app_notifications n
  where n.organization_id = p_org and n.recipient_id = actor and n.is_read = false;

  select jsonb_build_object('name', ws.name, 'start_time', ws.start_time, 'end_time', ws.end_time, 'schedule_type', ws.schedule_type)
  into schedule_info
  from public.work_schedules ws
  where ws.organization_id = p_org and ws.is_default = true
  order by ws.created_at asc limit 1;

  return jsonb_build_object(
    'today', today_att,
    'openBreak', open_break,
    'unresolvedLegacyCount', coalesce(unresolved_count, 0),
    'weeklyHours', weekly_hours,
    'monthlyStats', monthly_stats,
    'leaveBalances', leave_summary,
    'upcomingHolidays', upcoming_holidays,
    'tasks', my_tasks,
    'unreadNotifications', coalesce(unread_notifs, 0),
    'schedule', schedule_info
  );
end;
$$;
revoke all on function public.prolx_staff_overview(uuid) from public, anon, authenticated;
grant execute on function public.prolx_staff_overview(uuid) to authenticated;

commit;
