begin;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null check (length(trim(name)) between 1 and 160),
  timezone text not null default 'Asia/Karachi'
);
insert into public.organizations (slug, name) values ('prolx', 'Prolx Limited');

create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  name text not null check (length(trim(name)) between 1 and 120),
  archived_at timestamptz,
  unique (organization_id, id)
);

alter table public.departments
  add column if not exists organization_id uuid references public.organizations,
  add column if not exists archived_at timestamptz;

update public.departments
set organization_id = (select id from public.organizations where slug = 'prolx')
where organization_id is null;

alter table public.departments
  alter column organization_id set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'departments'
      and c.contype = 'u'
      and (
        select array_agg(a.attname::text order by k.ord)
        from unnest(c.conkey) with ordinality as k(attnum, ord)
        join pg_attribute a on a.attrelid = t.oid and a.attnum = k.attnum
      ) = array['organization_id', 'id']
  ) then
    alter table public.departments
      add constraint departments_organization_id_id_key unique (organization_id, id);
  end if;
end;
$$;

create unique index if not exists department_name on public.departments (organization_id, lower(trim(name))) where archived_at is null;

create table public.employees (
  profile_id uuid primary key references public.profiles on delete restrict,
  organization_id uuid not null references public.organizations,
  department_id uuid,
  designation text check (length(designation) <= 160),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, department_id) references public.departments (organization_id, id)
);

insert into public.employees (profile_id, organization_id)
select p.id, o.id from public.profiles p cross join public.organizations o
where o.slug = 'prolx' and p.role = 'staff';

create table public.workspace_roles (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles on delete restrict,
  organization_id uuid not null references public.organizations,
  workspace text not null check (workspace in ('hr', 'management', 'team', 'staff', 'sales', 'finance')),
  department_id uuid,
  expires_at timestamptz,
  granted_by uuid not null references public.profiles on delete restrict,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references public.profiles on delete restrict,
  foreign key (organization_id, department_id) references public.departments (organization_id, id),
  check ((workspace = 'team' and department_id is not null) or (workspace <> 'team' and department_id is null)),
  check ((revoked_at is null) = (revoked_by is null))
);
create unique index workspace_roles_current on public.workspace_roles
  (profile_id, organization_id, workspace, coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where revoked_at is null;
create index workspace_roles_actor on public.workspace_roles (profile_id, organization_id, workspace) where revoked_at is null;

create table public.prolx_audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations,
  actor_id uuid not null references public.profiles on delete restrict,
  workspace text not null,
  action text not null,
  resource text not null,
  resource_id text not null,
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index prolx_audit_org_recent on public.prolx_audit_logs (organization_id, created_at desc, id desc);

-- Check the live profile and one complete grant together for each authorization decision.
create function public.prolx_can(p_workspace text, p_org uuid, p_department uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.organizations o on o.id = p_org
    where p.id = auth.uid() and p.status = 'active' and (
      (o.slug = 'prolx' and p.role = case p_workspace when 'executive' then 'admin' when 'staff' then 'staff' when 'client' then 'client' end)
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

create function public.prolx_workspaces()
returns table (organization_id uuid, organization_name text, workspace text, department_id uuid)
language sql stable security definer set search_path = '' as $$
  select o.id, o.name, case p.role when 'admin' then 'executive' else p.role end, null::uuid
  from public.profiles p cross join public.organizations o
  where p.id = auth.uid() and p.status = 'active' and o.slug = 'prolx'
  union
  select g.organization_id, o.name, g.workspace, g.department_id
  from public.workspace_roles g join public.organizations o on o.id = g.organization_id
  where g.profile_id = auth.uid() and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
    and public.prolx_can(g.workspace, g.organization_id, g.department_id);
$$;

create function public.prolx_require(p_workspace text, p_org uuid, p_department uuid default null)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if public.prolx_can(p_workspace, p_org, p_department) is distinct from true then
    raise exception 'Workspace access denied' using errcode = '42501';
  end if;
end;
$$;

create function public.prolx_audit(p_org uuid, p_workspace text, p_action text, p_resource text, p_resource_id text, p_changes jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.prolx_audit_logs (organization_id, actor_id, workspace, action, resource, resource_id, changes)
  values (p_org, auth.uid(), p_workspace, p_action, p_resource, p_resource_id, p_changes);
$$;

create function public.prolx_assign_role(p_org uuid, p_profile uuid, p_workspace text, p_department uuid, p_expires timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require('executive', p_org);
  if p_profile = auth.uid() or not exists (select 1 from public.profiles where id = p_profile and status = 'active') then
    raise exception 'Select another active account' using errcode = '22023';
  end if;
  if p_expires <= now() or (p_department is not null and not exists (
    select 1 from public.departments where id = p_department and organization_id = p_org and archived_at is null
  )) then raise exception 'Role expiry or department is invalid' using errcode = '22023'; end if;
  update public.workspace_roles set revoked_at = now(), revoked_by = auth.uid()
    where organization_id = p_org and profile_id = p_profile and workspace = p_workspace
      and department_id is not distinct from p_department and revoked_at is null and expires_at <= now();
  insert into public.workspace_roles (organization_id, profile_id, workspace, department_id, expires_at, granted_by)
  values (p_org, p_profile, p_workspace, p_department, p_expires, auth.uid()) returning id into result_id;
  perform public.prolx_audit(p_org, 'executive', 'grant', 'workspace_role', result_id::text,
    jsonb_build_object('profile_id', p_profile, 'workspace', p_workspace, 'department_id', p_department, 'expires_at', p_expires));
  return result_id;
end;
$$;

create function public.prolx_revoke_role(p_org uuid, p_grant uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare affected public.workspace_roles;
begin
  perform public.prolx_require('executive', p_org);
  update public.workspace_roles set revoked_at = now(), revoked_by = auth.uid()
  where id = p_grant and organization_id = p_org and revoked_at is null and profile_id <> auth.uid() returning * into affected;
  if not found then raise exception 'Role assignment unavailable' using errcode = '22023'; end if;
  perform public.prolx_audit(p_org, 'executive', 'revoke', 'workspace_role', affected.id::text,
    jsonb_build_object('profile_id', affected.profile_id, 'workspace', affected.workspace, 'department_id', affected.department_id));
end;
$$;

create function public.prolx_save_department(p_org uuid, p_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require('executive', p_org);
  insert into public.departments (organization_id, name) values (p_org, trim(p_name)) returning id into result_id;
  perform public.prolx_audit(p_org, 'executive', 'create', 'department', result_id::text);
  return result_id;
end;
$$;

create function public.prolx_save_employee(p_org uuid, p_workspace text, p_profile uuid, p_department uuid, p_designation text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_workspace not in ('executive', 'hr') or p_workspace is null then
    raise exception 'Employee management access denied' using errcode = '42501';
  end if;
  perform public.prolx_require(p_workspace, p_org);
  if not exists (select 1 from public.profiles p where p.id = p_profile and p.status = 'active' and p.role in ('staff', 'admin'))
    or (p_department is not null and not exists (
      select 1 from public.departments where id = p_department and organization_id = p_org and archived_at is null
    )) then raise exception 'Employee or department is unavailable' using errcode = '22023'; end if;
  insert into public.employees (profile_id, organization_id, department_id, designation)
  values (p_profile, p_org, p_department, nullif(trim(p_designation), ''))
  on conflict (profile_id) do update set department_id = excluded.department_id, designation = excluded.designation, updated_at = now()
  where employees.organization_id = excluded.organization_id;
  if not found then raise exception 'Employee is outside this organization' using errcode = '42501'; end if;
  perform public.prolx_audit(p_org, p_workspace, 'save', 'employee', p_profile::text, jsonb_build_object('department_id', p_department));
end;
$$;

create function public.prolx_accounts(p_org uuid, p_workspace text, p_search text default '', p_offset integer default 0)
returns table (id uuid, full_name text, email text, role text, status text, department_id uuid, designation text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_workspace not in ('executive', 'hr') or p_workspace is null then
    raise exception 'Account directory access denied' using errcode = '42501';
  end if;
  perform public.prolx_require(p_workspace, p_org);
  return query select p.id, p.full_name, p.email, p.role, p.status, e.department_id, e.designation
    from public.profiles p left join public.employees e on e.profile_id = p.id and e.organization_id = p_org
    where (p_workspace = 'executive' or e.profile_id is not null or p.role = 'staff')
      and (coalesce(p.full_name, '') ilike '%' || left(coalesce(p_search, ''), 100) || '%'
        or coalesce(p.email, '') ilike '%' || left(coalesce(p_search, ''), 100) || '%')
    order by p.full_name nulls last, p.id limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

alter table public.organizations enable row level security;
alter table public.departments enable row level security;
alter table public.employees enable row level security;
alter table public.workspace_roles enable row level security;
alter table public.prolx_audit_logs enable row level security;

revoke all on public.organizations, public.departments, public.employees, public.workspace_roles, public.prolx_audit_logs from public, anon, authenticated;
grant select on public.departments, public.workspace_roles, public.prolx_audit_logs to authenticated;
drop policy if exists departments_read on public.departments;
create policy departments_read on public.departments for select to authenticated using (
  public.prolx_can('executive', organization_id) or public.prolx_can('hr', organization_id)
  or public.prolx_can('management', organization_id) or public.prolx_can('team', organization_id, id)
);
create policy workspace_roles_read on public.workspace_roles for select to authenticated using (public.prolx_can('executive', organization_id));
create policy prolx_audit_read on public.prolx_audit_logs for select to authenticated using (public.prolx_can('executive', organization_id));

revoke all on function public.prolx_can(text, uuid, uuid), public.prolx_workspaces(), public.prolx_require(text, uuid, uuid),
  public.prolx_audit(uuid, text, text, text, text, jsonb), public.prolx_assign_role(uuid, uuid, text, uuid, timestamptz),
  public.prolx_revoke_role(uuid, uuid), public.prolx_save_department(uuid, text),
  public.prolx_save_employee(uuid, text, uuid, uuid, text), public.prolx_accounts(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.prolx_can(text, uuid, uuid), public.prolx_workspaces(),
  public.prolx_assign_role(uuid, uuid, text, uuid, timestamptz), public.prolx_revoke_role(uuid, uuid),
  public.prolx_save_department(uuid, text), public.prolx_save_employee(uuid, text, uuid, uuid, text),
  public.prolx_accounts(uuid, text, text, integer) to authenticated;

commit;
