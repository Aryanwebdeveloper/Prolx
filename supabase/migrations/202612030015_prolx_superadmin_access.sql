begin;

-- Ensure attendance columns expected by Prolx OS metrics and jobs exist on live databases
alter table public.attendance
  add column if not exists tracking_status text,
  add column if not exists last_active_time timestamptz,
  add column if not exists total_minutes integer,
  add column if not exists notes text,
  add column if not exists engine_version smallint not null default 1;

-- Grant Super Admin (profiles.role = 'admin' and status = 'active') full access across all internal Prolx OS workspaces
-- while keeping client portal isolated to clients and preserving scoped workspace_roles for all other users.

create or replace function public.prolx_can(p_workspace text, p_org uuid, p_department uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.organizations o on o.id = p_org
    where p.id = auth.uid() and p.status = 'active' and (
      (o.slug = 'prolx' and p.role = 'admin' and p_workspace in ('executive', 'hr', 'management', 'team', 'staff', 'sales', 'finance'))
      or (o.slug = 'prolx' and p.role = case p_workspace when 'staff' then 'staff' when 'client' then 'client' end)
      or exists (
        select 1 from public.workspace_roles g
        where g.profile_id = p.id and g.organization_id = o.id and g.workspace = p_workspace
          and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
          and (g.department_id is null or g.department_id = p_department)
          and (g.department_id is null or exists (select 1 from public.departments d where d.id = g.department_id and d.archived_at is null))
      )
    )
  );
$$;

create or replace function public.prolx_workspaces()
returns table (organization_id uuid, organization_name text, workspace text, department_id uuid)
language sql stable security definer set search_path = '' as $$
  select o.id, o.name, w.workspace, null::uuid
  from public.profiles p
  cross join public.organizations o
  cross join (values ('executive'), ('hr'), ('management'), ('staff'), ('sales'), ('finance')) as w(workspace)
  where p.id = auth.uid() and p.status = 'active' and p.role = 'admin' and o.slug = 'prolx'
  union
  select o.id, o.name, p.role, null::uuid
  from public.profiles p cross join public.organizations o
  where p.id = auth.uid() and p.status = 'active' and p.role in ('staff', 'client') and o.slug = 'prolx'
  union
  select g.organization_id, o.name, g.workspace, g.department_id
  from public.workspace_roles g join public.organizations o on o.id = g.organization_id
  where g.profile_id = auth.uid() and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
    and public.prolx_can(g.workspace, g.organization_id, g.department_id);
$$;

-- Re-create prolx_executive_metrics safely so executive overview always loads
create or replace function public.prolx_executive_metrics(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare business_day date;
begin
  perform public.prolx_require('executive', p_org);
  select (now() at time zone o.timezone)::date into business_day from public.organizations o where o.id = p_org;
  return jsonb_build_object(
    'activeEmployees', (select count(*) from public.employees e join public.profiles p on p.id = e.profile_id where e.organization_id = p_org and p.status = 'active'),
    'openProjects', (select count(*) from public.projects p where p.organization_id = p_org and p.status in ('planned','active','on_hold')),
    'overdueTasks', (select count(*) from public.tasks t join public.projects p on p.id = t.project_id where p.organization_id = p_org and p.status not in ('complete','archived') and t.status <> 'done' and t.due_date < business_day),
    'openLeads', (select count(*) from public.leads l where l.organization_id = p_org and l.stage in ('new','qualified','proposal')),
    'pendingLeave', (select count(*) from public.leave_requests r where r.organization_id = p_org and r.status = 'pending'),
    'needsAttendanceReview', (select count(*) from public.attendance a where a.check_in is not null and a.check_out is null and a.tracking_status = 'Offline / Unverified')
  );
end;
$$;
revoke all on function public.prolx_executive_metrics(uuid) from public, anon, authenticated;
grant execute on function public.prolx_executive_metrics(uuid) to authenticated;

commit;

