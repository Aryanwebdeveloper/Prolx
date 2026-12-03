begin;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  department_id uuid not null,
  client_id uuid references public.profiles on delete restrict,
  name text not null check (length(trim(name)) between 1 and 160),
  status text not null default 'planned' check (status in ('planned', 'active', 'on_hold', 'complete', 'archived')),
  due_date date,
  created_by uuid not null references public.profiles on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (organization_id, department_id) references public.departments (organization_id, id)
);

alter table public.projects
  add column if not exists organization_id uuid references public.organizations,
  add column if not exists department_id uuid,
  add column if not exists client_id uuid references public.profiles on delete restrict,
  add column if not exists status text not null default 'planned',
  add column if not exists due_date date,
  add column if not exists created_by uuid references public.profiles on delete restrict,
  add column if not exists created_at timestamptz not null default now();

update public.projects
set organization_id = (select id from public.organizations where slug = 'prolx')
where organization_id is null;

alter table public.projects
  alter column organization_id set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'projects'
      and c.contype = 'f'
      and c.conname = 'projects_organization_id_department_id_fkey'
  ) then
    alter table public.projects
      add constraint projects_organization_id_department_id_fkey
      foreign key (organization_id, department_id) references public.departments (organization_id, id);
  end if;
end;
$$;

create index if not exists projects_by_department on public.projects (organization_id, department_id, created_at desc, id);
create index if not exists projects_by_client on public.projects (organization_id, client_id, created_at desc, id) where client_id is not null;

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects on delete restrict,
  assignee_id uuid not null references public.employees (profile_id) on delete restrict,
  title text not null check (length(trim(title)) between 1 and 160),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'review', 'done')),
  due_date date,
  created_by uuid not null references public.profiles on delete restrict,
  created_at timestamptz not null default now()
);

alter table public.tasks
  add column if not exists project_id uuid references public.projects on delete restrict,
  add column if not exists assignee_id uuid references public.employees (profile_id) on delete restrict,
  add column if not exists title text,
  add column if not exists status text not null default 'todo',
  add column if not exists due_date date,
  add column if not exists created_by uuid references public.profiles on delete restrict,
  add column if not exists created_at timestamptz not null default now();

create index if not exists tasks_by_project on public.tasks (project_id, created_at desc, id);
create index if not exists tasks_by_assignee on public.tasks (assignee_id, created_at desc, id);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  name text not null check (length(trim(name)) between 1 and 160),
  email text not null check (length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  source text check (length(source) <= 120),
  stage text not null default 'new' check (stage in ('new', 'qualified', 'proposal', 'won', 'lost')),
  owner_id uuid not null references public.profiles on delete restrict,
  created_at timestamptz not null default now()
);

alter table public.leads
  add column if not exists organization_id uuid references public.organizations,
  add column if not exists name text,
  add column if not exists email text,
  add column if not exists source text,
  add column if not exists stage text not null default 'new',
  add column if not exists owner_id uuid references public.profiles on delete restrict,
  add column if not exists created_at timestamptz not null default now();

update public.leads
set organization_id = (select id from public.organizations where slug = 'prolx')
where organization_id is null;

alter table public.leads
  alter column organization_id set not null;

create index if not exists leads_by_organization on public.leads (organization_id, created_at desc, id);

alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.leads enable row level security;
-- Use workspace-bound functions for reads and writes. Raw tables remain closed to API roles.
revoke all on public.projects, public.tasks, public.leads from public, anon, authenticated;

create function public.prolx_project_access(p_workspace text, p_project public.projects, p_write boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.prolx_can(p_workspace, p_project.organization_id, p_project.department_id) and case
    when p_workspace in ('executive', 'team', 'management') then true
    when not p_write and p_workspace = 'client' then p_project.client_id = auth.uid()
    when not p_write and p_workspace = 'staff' then exists (
      select 1 from public.tasks where project_id = p_project.id and assignee_id = auth.uid()
    )
    else false end;
$$;

create function public.prolx_projects(p_org uuid, p_workspace text, p_department uuid, p_search text, p_offset integer)
returns table (id uuid, name text, department text, status text, due_date date, task_count bigint, completed_tasks bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query select p.id, p.name, d.name, p.status, p.due_date, progress.total, progress.complete
  from public.projects p join public.departments d on d.id = p.department_id
  left join lateral (
    select count(*) total, count(*) filter (where t.status = 'done') complete from public.tasks t
    where t.project_id = p.id and (p_workspace <> 'staff' or t.assignee_id = auth.uid())
  ) progress on true
  where p.organization_id = p_org and (p_workspace <> 'team' or p.department_id = p_department)
    and p.status <> 'archived' and public.prolx_project_access(p_workspace, p)
    and p.name ilike '%' || left(coalesce(p_search, ''), 100) || '%'
  order by p.created_at desc, p.id limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create function public.prolx_tasks(p_org uuid, p_workspace text, p_department uuid, p_search text, p_offset integer)
returns table (id uuid, title text, project text, assignee text, status text, due_date date)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive', 'management', 'team', 'staff') then
    raise exception 'Task access denied' using errcode = '42501';
  end if;
  return query select t.id, t.title, p.name, coalesce(nullif(e.full_name, ''), 'Employee'), t.status, t.due_date
  from public.tasks t join public.projects p on p.id = t.project_id join public.profiles e on e.id = t.assignee_id
  where p.organization_id = p_org and (p_workspace <> 'team' or p.department_id = p_department)
    and p.status <> 'archived' and public.prolx_project_access(p_workspace, p)
    and (p_workspace <> 'staff' or t.assignee_id = auth.uid())
    and (t.title ilike '%' || left(coalesce(p_search, ''), 100) || '%' or p.name ilike '%' || left(coalesce(p_search, ''), 100) || '%')
  order by t.created_at desc, t.id limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create function public.prolx_create_project(p_org uuid, p_workspace text, p_department uuid, p_client uuid, p_name text, p_due date)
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
  insert into public.projects (organization_id, department_id, client_id, name, due_date, created_by)
  values (p_org, p_department, p_client, trim(p_name), p_due, auth.uid()) returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'project', result_id::text, jsonb_build_object('department_id', p_department, 'client_id', p_client));
  return result_id;
end;
$$;

create function public.prolx_update_project(p_org uuid, p_workspace text, p_department uuid, p_id uuid, p_before text, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare selected public.projects;
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  select * into selected from public.projects where id = p_id and organization_id = p_org for update;
  if not found or public.prolx_project_access(p_workspace, selected, true) is distinct from true
    or (p_workspace = 'team' and selected.department_id is distinct from p_department) then
    raise exception 'Project access denied' using errcode = '42501';
  end if;
  if p_before is distinct from selected.status or selected.status = 'archived' or p_status = selected.status then
    raise exception 'Project has changed or is archived' using errcode = '22023';
  end if;
  if p_status in ('complete', 'archived') and exists (select 1 from public.tasks where project_id = p_id and status <> 'done') then
    raise exception 'Resolve open tasks before closing a project' using errcode = '22023';
  end if;
  update public.projects set status = p_status where id = p_id;
  perform public.prolx_audit(p_org, p_workspace, 'status', 'project', p_id::text, jsonb_build_object('before', selected.status, 'after', p_status));
end;
$$;

create function public.prolx_create_task(p_org uuid, p_workspace text, p_department uuid, p_project uuid, p_assignee uuid, p_title text, p_due date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare selected public.projects; result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  select * into selected from public.projects where id = p_project and organization_id = p_org for update;
  if not found or public.prolx_project_access(p_workspace, selected, true) is distinct from true
    or (p_workspace = 'team' and selected.department_id is distinct from p_department) then
    raise exception 'Project access denied' using errcode = '42501';
  end if;
  if selected.status in ('complete', 'archived') or not exists (
    select 1 from public.employees e join public.profiles p on p.id = e.profile_id
    where e.profile_id = p_assignee and e.organization_id = p_org and e.department_id = selected.department_id and p.status = 'active'
  ) then raise exception 'Select an active employee in the project department' using errcode = '22023'; end if;
  insert into public.tasks (project_id, assignee_id, title, due_date, created_by)
  values (p_project, p_assignee, trim(p_title), p_due, auth.uid()) returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'task', result_id::text, jsonb_build_object('project_id', p_project, 'assignee_id', p_assignee));
  return result_id;
end;
$$;

create function public.prolx_update_task(p_org uuid, p_workspace text, p_department uuid, p_id uuid, p_before text, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare selected public.tasks; project public.projects;
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  select p.* into project from public.projects p join public.tasks t on t.project_id = p.id
    where t.id = p_id and p.organization_id = p_org for update of p;
  if not found or p_workspace not in ('executive', 'management', 'team', 'staff')
    or public.prolx_project_access(p_workspace, project) is distinct from true
    or (p_workspace = 'team' and project.department_id is distinct from p_department) then
    raise exception 'Task access denied' using errcode = '42501';
  end if;
  select * into strict selected from public.tasks where id = p_id for update;
  if p_workspace = 'staff' and (selected.assignee_id is distinct from auth.uid() or p_status = 'done' or selected.status = 'done') then
    raise exception 'Task approval requires a manager' using errcode = '42501';
  end if;
  if project.status in ('complete', 'archived') or p_before is distinct from selected.status or p_status = selected.status then
    raise exception 'Task has changed or the project has closed' using errcode = '22023';
  end if;
  if not coalesce((selected.status, p_status) in (('todo','in_progress'), ('in_progress','todo'), ('in_progress','review'),
    ('review','in_progress'), ('review','done'), ('done','in_progress')), false) then
    raise exception 'Invalid task transition' using errcode = '22023';
  end if;
  update public.tasks set status = p_status where id = p_id;
  perform public.prolx_audit(p_org, p_workspace, 'status', 'task', p_id::text, jsonb_build_object('before', selected.status, 'after', p_status));
end;
$$;

create function public.prolx_task_assignees(p_org uuid, p_workspace text, p_department uuid)
returns table (id uuid, full_name text, department_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive','management','team') then raise exception 'Directory access denied' using errcode = '42501'; end if;
  return query select p.id, coalesce(nullif(p.full_name, ''), 'Employee'), e.department_id
  from public.employees e join public.profiles p on p.id = e.profile_id
  where e.organization_id = p_org and e.department_id is not null and p.status = 'active'
    and (p_workspace <> 'team' or e.department_id = p_department)
  order by p.full_name, p.id limit 100;
end;
$$;

create function public.prolx_leads(p_org uuid, p_workspace text, p_search text, p_offset integer)
returns setof public.leads language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'sales') then raise exception 'Sales access denied' using errcode = '42501'; end if;
  return query select l.* from public.leads l where l.organization_id = p_org
    and (l.name ilike '%' || left(coalesce(p_search, ''), 100) || '%' or l.email ilike '%' || left(coalesce(p_search, ''), 100) || '%')
    order by l.created_at desc, l.id limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create function public.prolx_save_lead(p_org uuid, p_workspace text, p_id uuid, p_name text, p_email text, p_source text, p_before text, p_stage text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'sales') then raise exception 'Sales access denied' using errcode = '42501'; end if;
  if p_id is null then
    insert into public.leads (organization_id, name, email, source, owner_id)
      values (p_org, trim(p_name), lower(trim(p_email)), nullif(trim(p_source), ''), auth.uid()) returning id into result_id;
    perform public.prolx_audit(p_org, p_workspace, 'create', 'lead', result_id::text);
  else
    update public.leads set stage = p_stage where id = p_id and organization_id = p_org and stage = p_before and stage <> p_stage
      returning id into result_id;
    if not found then raise exception 'Lead unavailable or stage has changed' using errcode = '22023'; end if;
    perform public.prolx_audit(p_org, p_workspace, 'stage', 'lead', result_id::text, jsonb_build_object('before', p_before, 'after', p_stage));
  end if;
  return result_id;
end;
$$;

-- The existing invoice table remains the single billing register. Avoid exposing private document URLs here.
create function public.prolx_invoices(p_org uuid, p_workspace text, p_search text, p_offset integer)
returns table (id text, client text, status text, issue_date date, due_date date, total numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'finance', 'client') or not exists (select 1 from public.organizations o where o.id = p_org and o.slug = 'prolx') then
    raise exception 'Invoice access denied' using errcode = '42501';
  end if;
  return query select i.id, p.full_name, i.status, i.issue_date, i.due_date, i.total
  from public.invoices i left join public.profiles p on p.id = i.client_id
  where (p_workspace <> 'client' or (i.client_id = auth.uid() and i.status <> 'draft'))
    and i.id ilike '%' || left(coalesce(p_search, ''), 100) || '%'
  order by i.issue_date desc, i.id limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

revoke all on function public.prolx_project_access(text, public.projects, boolean),
  public.prolx_projects(uuid, text, uuid, text, integer), public.prolx_tasks(uuid, text, uuid, text, integer),
  public.prolx_create_project(uuid, text, uuid, uuid, text, date), public.prolx_update_project(uuid, text, uuid, uuid, text, text),
  public.prolx_create_task(uuid, text, uuid, uuid, uuid, text, date), public.prolx_update_task(uuid, text, uuid, uuid, text, text),
  public.prolx_task_assignees(uuid, text, uuid), public.prolx_leads(uuid, text, text, integer),
  public.prolx_save_lead(uuid, text, uuid, text, text, text, text, text), public.prolx_invoices(uuid, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.prolx_projects(uuid, text, uuid, text, integer), public.prolx_tasks(uuid, text, uuid, text, integer),
  public.prolx_create_project(uuid, text, uuid, uuid, text, date), public.prolx_update_project(uuid, text, uuid, uuid, text, text),
  public.prolx_create_task(uuid, text, uuid, uuid, uuid, text, date), public.prolx_update_task(uuid, text, uuid, uuid, text, text),
  public.prolx_task_assignees(uuid, text, uuid), public.prolx_leads(uuid, text, text, integer),
  public.prolx_save_lead(uuid, text, uuid, text, text, text, text, text), public.prolx_invoices(uuid, text, text, integer) to authenticated;

commit;
