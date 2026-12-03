begin;

-- 1. Project Milestones
create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  project_id uuid not null references public.projects on delete cascade,
  title text not null check (length(trim(title)) between 1 and 160),
  acceptance_criteria text check (length(acceptance_criteria) <= 1000),
  due_date date,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'ready_for_review', 'approved', 'revision_requested')),
  client_approved boolean not null default false,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists milestones_project_idx on public.milestones (organization_id, project_id, due_date);

-- 2. Project Risks & Blockers
create table if not exists public.project_risks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  project_id uuid not null references public.projects on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high', 'critical')),
  mitigation text check (length(mitigation) <= 1000),
  status text not null default 'open' check (status in ('open', 'mitigating', 'resolved')),
  owner_id uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);

-- 3. Timesheets
create table if not exists public.timesheets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  profile_id uuid not null references public.employees (profile_id) on delete restrict,
  project_id uuid not null references public.projects on delete restrict,
  task_id uuid references public.tasks on delete set null,
  work_date date not null,
  hours numeric(5,2) not null check (hours > 0 and hours <= 24),
  billable boolean not null default true,
  description text not null check (length(trim(description)) between 1 and 500),
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists timesheets_org_date_idx on public.timesheets (organization_id, work_date desc, profile_id);

-- 4. Daily Standups
create table if not exists public.daily_standups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  profile_id uuid not null references public.employees (profile_id) on delete restrict,
  standup_date date not null default ((now() at time zone 'Asia/Karachi')::date),
  yesterday_work text not null check (length(trim(yesterday_work)) between 1 and 1500),
  today_plan text not null check (length(trim(today_plan)) between 1 and 1500),
  blockers text check (length(blockers) <= 1000),
  needs_help boolean not null default false,
  created_at timestamptz not null default now(),
  unique (organization_id, profile_id, standup_date)
);

-- 5. Employee Goals & Performance Reviews
create table if not exists public.employee_goals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  profile_id uuid not null references public.employees (profile_id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  target_date date,
  progress integer not null default 0 check (progress between 0 and 100),
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.performance_reviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  profile_id uuid not null references public.employees (profile_id) on delete restrict,
  reviewer_id uuid references public.profiles on delete set null,
  period_label text not null check (length(trim(period_label)) between 1 and 60),
  task_delivery_score numeric(5,2) not null default 0 check (task_delivery_score between 0 and 100),
  quality_score numeric(5,2) not null default 0 check (quality_score between 0 and 100),
  deadline_score numeric(5,2) not null default 0 check (deadline_score between 0 and 100),
  collaboration_score numeric(5,2) not null default 0 check (collaboration_score between 0 and 100),
  attendance_score numeric(5,2) not null default 0 check (attendance_score between 0 and 100),
  overall_score numeric(5,2) generated always as (
    round((task_delivery_score * 0.30 + quality_score * 0.30 + deadline_score * 0.20 + collaboration_score * 0.10 + attendance_score * 0.10), 2)
  ) stored,
  feedback text check (length(feedback) <= 2000),
  self_evaluation text check (length(self_evaluation) <= 2000),
  status text not null default 'draft' check (status in ('draft', 'shared', 'acknowledged')),
  created_at timestamptz not null default now()
);

-- 6. Client Change Requests & Support Tickets
create table if not exists public.change_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  project_id uuid not null references public.projects on delete cascade,
  requested_by uuid not null references public.profiles on delete restrict,
  title text not null check (length(trim(title)) between 1 and 160),
  description text not null check (length(trim(description)) between 3 and 2000),
  impact_summary text check (length(impact_summary) <= 1000),
  status text not null default 'submitted' check (status in ('submitted', 'under_review', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  requester_id uuid references public.profiles on delete set null,
  requester_email text check (length(requester_email) <= 254),
  category text not null default 'general' check (category in ('general', 'technical', 'billing', 'project', 'account')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  subject text not null check (length(trim(subject)) between 1 and 200),
  description text not null check (length(trim(description)) between 3 and 4000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  assigned_to uuid references public.profiles on delete set null,
  resolution_note text check (length(resolution_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.milestones enable row level security;
alter table public.project_risks enable row level security;
alter table public.timesheets enable row level security;
alter table public.daily_standups enable row level security;
alter table public.employee_goals enable row level security;
alter table public.performance_reviews enable row level security;
alter table public.change_requests enable row level security;
alter table public.support_tickets enable row level security;

revoke all on public.milestones, public.project_risks, public.timesheets, public.daily_standups,
  public.employee_goals, public.performance_reviews, public.change_requests, public.support_tickets from public, anon, authenticated;

-- Milestones RPCs
create function public.prolx_milestones(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, project_id uuid, project_name text, title text, acceptance_criteria text, due_date date, status text, client_approved boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query
    select m.id, m.project_id, pr.name, m.title, m.acceptance_criteria, m.due_date, m.status, m.client_approved
    from public.milestones m
    join public.projects pr on pr.id = m.project_id
    where m.organization_id = p_org
      and (p_workspace in ('executive', 'management') or (p_workspace = 'team' and pr.department_id = p_department)
        or (p_workspace = 'client' and pr.client_id = auth.uid())
        or (p_workspace = 'staff' and exists (select 1 from public.tasks t where t.project_id = pr.id and t.assignee_id = auth.uid())))
    order by m.due_date nulls last, m.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_milestones(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_milestones(uuid, text, uuid) to authenticated;

create function public.prolx_save_milestone(p_org uuid, p_workspace text, p_department uuid, p_project uuid, p_title text, p_criteria text, p_due date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive', 'management', 'team') then raise exception 'Milestone creation denied' using errcode = '42501'; end if;
  if not exists (select 1 from public.projects pr where pr.id = p_project and pr.organization_id = p_org and (p_workspace <> 'team' or pr.department_id = p_department)) then
    raise exception 'Project not in scope' using errcode = '42501';
  end if;
  insert into public.milestones (organization_id, project_id, title, acceptance_criteria, due_date, created_by)
  values (p_org, p_project, trim(p_title), nullif(trim(coalesce(p_criteria, '')), ''), p_due, auth.uid()) returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'milestone', result_id::text, jsonb_build_object('project_id', p_project));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_milestone(uuid, text, uuid, uuid, text, text, date) from public, anon, authenticated;
grant execute on function public.prolx_save_milestone(uuid, text, uuid, uuid, text, text, date) to authenticated;

create function public.prolx_update_milestone(p_org uuid, p_workspace text, p_department uuid, p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare ms public.milestones; pr public.projects;
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  select * into ms from public.milestones where id = p_id and organization_id = p_org for update;
  if not found then raise exception 'Milestone not found' using errcode = '22023'; end if;
  select * into pr from public.projects where id = ms.project_id;
  if p_workspace = 'client' then
    if pr.client_id is distinct from auth.uid() or p_status not in ('approved', 'revision_requested') then
      raise exception 'Client milestone action denied' using errcode = '42501';
    end if;
    update public.milestones set status = p_status, client_approved = (p_status = 'approved') where id = p_id;
  elsif p_workspace in ('executive', 'management', 'team') then
    if p_workspace = 'team' and pr.department_id is distinct from p_department then raise exception 'Out of department scope' using errcode = '42501'; end if;
    update public.milestones set status = p_status where id = p_id;
  else
    raise exception 'Milestone update denied' using errcode = '42501';
  end if;
  perform public.prolx_audit(p_org, p_workspace, 'update', 'milestone', p_id::text, jsonb_build_object('status', p_status));
end;
$$;
revoke all on function public.prolx_update_milestone(uuid, text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_update_milestone(uuid, text, uuid, uuid, text) to authenticated;

-- Project Risks RPCs
create function public.prolx_risks(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, project_name text, title text, severity text, mitigation text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive', 'management', 'team') then raise exception 'Risk access denied' using errcode = '42501'; end if;
  return query
    select r.id, pr.name, r.title, r.severity, r.mitigation, r.status
    from public.project_risks r join public.projects pr on pr.id = r.project_id
    where r.organization_id = p_org and (p_workspace <> 'team' or pr.department_id = p_department)
    order by r.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_risks(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_risks(uuid, text, uuid) to authenticated;

create function public.prolx_save_risk(p_org uuid, p_workspace text, p_department uuid, p_project uuid, p_title text, p_severity text, p_mitigation text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive', 'management', 'team') then raise exception 'Risk creation denied' using errcode = '42501'; end if;
  insert into public.project_risks (organization_id, project_id, title, severity, mitigation, owner_id)
  values (p_org, p_project, trim(p_title), coalesce(p_severity, 'medium'), p_mitigation, auth.uid()) returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'project_risk', result_id::text, jsonb_build_object('severity', p_severity));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_risk(uuid, text, uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.prolx_save_risk(uuid, text, uuid, uuid, text, text, text) to authenticated;

-- Timesheets RPCs
create function public.prolx_timesheets(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, employee text, project_name text, work_date date, hours numeric, billable boolean, description text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query
    select ts.id, coalesce(p.full_name, p.email, 'Employee'), pr.name, ts.work_date, ts.hours, ts.billable, ts.description, ts.status
    from public.timesheets ts
    join public.profiles p on p.id = ts.profile_id
    join public.projects pr on pr.id = ts.project_id
    where ts.organization_id = p_org
      and (p_workspace in ('executive', 'management', 'finance') or (p_workspace = 'team' and pr.department_id = p_department) or ts.profile_id = auth.uid())
    order by ts.work_date desc, ts.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_timesheets(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_timesheets(uuid, text, uuid) to authenticated;

create function public.prolx_save_timesheet(p_org uuid, p_project uuid, p_date date, p_hours numeric, p_billable boolean, p_desc text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require('staff', p_org);
  insert into public.timesheets (organization_id, profile_id, project_id, work_date, hours, billable, description)
  values (p_org, auth.uid(), p_project, p_date, p_hours, coalesce(p_billable, true), trim(p_desc)) returning id into result_id;
  perform public.prolx_audit(p_org, 'staff', 'create', 'timesheet', result_id::text, jsonb_build_object('hours', p_hours));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_timesheet(uuid, uuid, date, numeric, boolean, text) from public, anon, authenticated;
grant execute on function public.prolx_save_timesheet(uuid, uuid, date, numeric, boolean, text) to authenticated;

-- Daily Standups RPCs
create function public.prolx_standups(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, employee text, standup_date date, yesterday_work text, today_plan text, blockers text, needs_help boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query
    select ds.id, coalesce(p.full_name, p.email, 'Employee'), ds.standup_date, ds.yesterday_work, ds.today_plan, ds.blockers, ds.needs_help
    from public.daily_standups ds
    join public.profiles p on p.id = ds.profile_id
    left join public.employees e on e.profile_id = ds.profile_id
    where ds.organization_id = p_org
      and (p_workspace in ('executive', 'management', 'hr') or (p_workspace = 'team' and e.department_id = p_department) or ds.profile_id = auth.uid())
    order by ds.standup_date desc, ds.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_standups(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_standups(uuid, text, uuid) to authenticated;

create function public.prolx_save_standup(p_org uuid, p_yesterday text, p_today text, p_blockers text default null, p_help boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  result_id uuid;
  bday date := (now() at time zone 'Asia/Karachi')::date;
begin
  perform public.prolx_require('staff', p_org);
  insert into public.daily_standups (organization_id, profile_id, standup_date, yesterday_work, today_plan, blockers, needs_help)
  values (p_org, auth.uid(), bday, trim(p_yesterday), trim(p_today), nullif(trim(coalesce(p_blockers, '')), ''), coalesce(p_help, false))
  on conflict (organization_id, profile_id, standup_date) do update set
    yesterday_work = excluded.yesterday_work, today_plan = excluded.today_plan, blockers = excluded.blockers, needs_help = excluded.needs_help
  returning id into result_id;
  return result_id;
end;
$$;
revoke all on function public.prolx_save_standup(uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.prolx_save_standup(uuid, text, text, text, boolean) to authenticated;

-- Performance Reviews RPCs
create function public.prolx_performance_reviews(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, employee text, period_label text, task_delivery_score numeric, quality_score numeric, deadline_score numeric, collaboration_score numeric, attendance_score numeric, overall_score numeric, feedback text, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query
    select pr.id, coalesce(p.full_name, p.email, 'Employee'), pr.period_label,
      pr.task_delivery_score, pr.quality_score, pr.deadline_score, pr.collaboration_score, pr.attendance_score, pr.overall_score,
      pr.feedback, pr.status
    from public.performance_reviews pr
    join public.profiles p on p.id = pr.profile_id
    left join public.employees e on e.profile_id = pr.profile_id
    where pr.organization_id = p_org
      and (p_workspace in ('executive', 'hr', 'management') or (p_workspace = 'team' and e.department_id = p_department) or (pr.profile_id = auth.uid() and pr.status <> 'draft'))
    order by pr.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_performance_reviews(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.prolx_performance_reviews(uuid, text, uuid) to authenticated;

create function public.prolx_save_performance_review(
  p_org uuid, p_workspace text, p_department uuid, p_profile uuid, p_period text,
  p_delivery numeric, p_quality numeric, p_deadline numeric, p_collab numeric, p_attendance numeric, p_feedback text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive', 'hr', 'management', 'team') then raise exception 'Performance review denied' using errcode = '42501'; end if;
  if p_profile = auth.uid() then raise exception 'Cannot evaluate yourself' using errcode = '42501'; end if;
  insert into public.performance_reviews (organization_id, profile_id, reviewer_id, period_label, task_delivery_score, quality_score, deadline_score, collaboration_score, attendance_score, feedback, status)
  values (p_org, p_profile, auth.uid(), trim(p_period), p_delivery, p_quality, p_deadline, p_collab, p_attendance, p_feedback, 'shared')
  returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'performance_review', result_id::text, jsonb_build_object('profile_id', p_profile, 'period', trim(p_period)));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_performance_review(uuid, text, uuid, uuid, text, numeric, numeric, numeric, numeric, numeric, text) from public, anon, authenticated;
grant execute on function public.prolx_save_performance_review(uuid, text, uuid, uuid, text, numeric, numeric, numeric, numeric, numeric, text) to authenticated;

-- Change Requests & Support Tickets RPCs
create function public.prolx_change_requests(p_org uuid, p_workspace text)
returns table (id uuid, project_name text, requester text, title text, description text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query
    select cr.id, pr.name, coalesce(p.full_name, p.email, 'Client'), cr.title, cr.description, cr.status, cr.created_at
    from public.change_requests cr
    join public.projects pr on pr.id = cr.project_id
    join public.profiles p on p.id = cr.requested_by
    where cr.organization_id = p_org
      and (p_workspace in ('executive', 'management') or (p_workspace = 'client' and pr.client_id = auth.uid()))
    order by cr.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_change_requests(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_change_requests(uuid, text) to authenticated;

create function public.prolx_save_change_request(p_org uuid, p_project uuid, p_title text, p_desc text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require('client', p_org);
  if not exists (select 1 from public.projects pr where pr.id = p_project and pr.organization_id = p_org and pr.client_id = auth.uid()) then
    raise exception 'Project not authorized' using errcode = '42501';
  end if;
  insert into public.change_requests (organization_id, project_id, requested_by, title, description)
  values (p_org, p_project, auth.uid(), trim(p_title), trim(p_desc)) returning id into result_id;
  perform public.prolx_audit(p_org, 'client', 'create', 'change_request', result_id::text, jsonb_build_object('project_id', p_project));
  return result_id;
end;
$$;
revoke all on function public.prolx_save_change_request(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.prolx_save_change_request(uuid, uuid, text, text) to authenticated;

create function public.prolx_submit_support_ticket(p_category text, p_priority text, p_subject text, p_desc text, p_email text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  org uuid := (select o.id from public.organizations o where o.slug = 'prolx');
  result_id uuid;
begin
  insert into public.support_tickets (organization_id, requester_id, requester_email, category, priority, subject, description)
  values (org, auth.uid(), nullif(trim(coalesce(p_email, '')), ''), coalesce(p_category, 'general'), coalesce(p_priority, 'normal'), trim(p_subject), trim(p_desc))
  returning id into result_id;
  return result_id;
end;
$$;
revoke all on function public.prolx_submit_support_ticket(text, text, text, text, text) from public;
grant execute on function public.prolx_submit_support_ticket(text, text, text, text, text) to anon, authenticated;

create function public.prolx_support_tickets(p_org uuid, p_workspace text)
returns table (id uuid, requester text, category text, priority text, subject text, status text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query
    select st.id, coalesce(p.full_name, st.requester_email, 'Visitor'), st.category, st.priority, st.subject, st.status, st.created_at
    from public.support_tickets st
    left join public.profiles p on p.id = st.requester_id
    where st.organization_id = p_org
      and (p_workspace in ('executive', 'management') or st.requester_id = auth.uid())
    order by st.created_at desc limit 50;
end;
$$;
revoke all on function public.prolx_support_tickets(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_support_tickets(uuid, text) to authenticated;

commit;

