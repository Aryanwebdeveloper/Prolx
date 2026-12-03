-- Migration 0023: Unified People & Organization Management, Multi-Role Access, Secure Messaging & Public Team Sync
begin;

-- ============================================================================
-- 1. PROFILES & ACCOUNT LIFECYCLE EXTENSIONS
-- ============================================================================
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.profiles drop constraint if exists %I', c.conname);
  end loop;
end;
$$;

alter table public.profiles
  add column if not exists invited_at timestamptz,
  add column if not exists invited_by uuid references public.profiles(id) on delete set null,
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_reason text,
  add column if not exists archived_at timestamptz,
  add column if not exists archived_reason text,
  add column if not exists last_password_reset_at timestamptz,
  add column if not exists public_photo_sync boolean not null default false;

alter table public.profiles
  add constraint profiles_status_check
  check (status in ('invited', 'pending', 'active', 'rejected', 'suspended', 'archived'));

-- Ensure unique employee_id when present
create unique index if not exists profiles_employee_id_unique
  on public.profiles (upper(trim(employee_id)))
  where employee_id is not null and length(trim(employee_id)) > 0;

-- Sequence for PRX-XXXX employee IDs
create sequence if not exists public.prolx_employee_code_seq start with 1001;

-- Sync existing numeric codes into sequence if any
do $$
declare
  max_num bigint;
begin
  select max((regexp_match(employee_id, '(\d+)$'))[1]::bigint)
  into max_num
  from public.profiles
  where employee_id ~ '(\d+)$';
  if max_num is not null and max_num >= 1001 then
    perform setval('public.prolx_employee_code_seq', max_num);
  end if;
end;
$$;

-- Backfill employee_id for existing non-client profiles that don't have one
do $$
declare
  rec record;
  next_code text;
begin
  for rec in
    select id
    from public.profiles
    where role <> 'client'
      and (employee_id is null or length(trim(employee_id)) = 0)
    order by created_at asc, id asc
  loop
    next_code := 'PRX-' || lpad(nextval('public.prolx_employee_code_seq')::text, 4, '0');
    update public.profiles set employee_id = next_code where id = rec.id;
  end loop;
end;
$$;

-- ============================================================================
-- 2. EMPLOYEES TABLE NORMALIZATION & SYNC
-- ============================================================================
alter table public.employees
  add column if not exists employee_code text,
  add column if not exists work_arrangement text not null default 'onsite',
  add column if not exists work_schedule_id uuid references public.work_schedules(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.employees'::regclass
      and conname = 'employees_work_arrangement_check'
  ) then
    alter table public.employees
      add constraint employees_work_arrangement_check
      check (work_arrangement in ('onsite', 'hybrid', 'remote'));
  end if;
end;
$$;

-- Expand employees_employment_status_check to support onboarding, on_leave, suspended, terminated alongside legacy values
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.employees'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%employment_status%'
  loop
    execute format('alter table public.employees drop constraint if exists %I', c.conname);
  end loop;
end;
$$;

alter table public.employees
  add constraint employees_employment_status_check
  check (employment_status in ('active', 'probation', 'onboarding', 'on_leave', 'notice', 'suspended', 'offboarded', 'terminated'));

-- Sync employee_code from profiles.employee_id
update public.employees e
set employee_code = p.employee_id
from public.profiles p
where e.profile_id = p.id
  and (e.employee_code is null or e.employee_code <> p.employee_id)
  and p.employee_id is not null;

-- Pending, rejected, suspended, archived accounts must NOT have active employment_status
update public.employees e
set employment_status = case
  when p.status in ('archived') then 'terminated'
  when p.status in ('suspended', 'rejected') then 'suspended'
  when p.status in ('pending', 'invited') then 'onboarding'
  else e.employment_status
end
from public.profiles p
where e.profile_id = p.id
  and p.status <> 'active'
  and e.employment_status = 'active';

-- Ensure every non-client active/pending/invited/suspended/archived profile has an employees row
insert into public.employees (profile_id, organization_id, employee_code, employment_status)
select p.id, o.id, p.employee_id,
  case when p.status = 'active' then 'active' when p.status in ('pending', 'invited') then 'onboarding' else 'suspended' end
from public.profiles p
cross join public.organizations o
where o.slug = 'prolx'
  and p.role <> 'client'
  and not exists (select 1 from public.employees e where e.profile_id = p.id)
on conflict (profile_id) do nothing;

-- ============================================================================
-- 3. FOUR PRIMARY DEPARTMENTS & CONFIGURABLE TEAMS
-- ============================================================================
alter table public.departments
  add column if not exists is_primary boolean not null default false,
  add column if not exists icon text,
  add column if not exists accent_color text,
  add column if not exists corporate_manager_id uuid references public.profiles(id) on delete set null;

alter table public.teams
  add column if not exists description text,
  add column if not exists is_active boolean not null default true,
  add column if not exists archived_at timestamptz;

alter table public.team_memberships
  add column if not exists role_in_team text not null default 'member';

-- Safely map existing departments to the 4 primary departments without creating duplicates
do $$
declare
  v_org uuid;
  v_dev uuid;
  v_des uuid;
  v_mkt uuid;
  v_hr uuid;
begin
  select id into v_org from public.organizations where slug = 'prolx' limit 1;
  if v_org is null then return; end if;

  -- 1. Software Development (reuse 'Engineering' or 'Software Development')
  select id into v_dev from public.departments
  where organization_id = v_org and archived_at is null
    and lower(trim(name)) in ('software development', 'engineering')
  order by case when lower(trim(name)) = 'software development' then 0 else 1 end
  limit 1;

  if v_dev is not null then
    update public.departments
    set name = 'Software Development',
        code = 'DEV',
        description = 'Full stack, frontend, backend, mobile, WordPress, QA & DevOps engineering',
        is_primary = true,
        icon = 'Code2',
        accent_color = '#008C83'
    where id = v_dev;
  else
    insert into public.departments (organization_id, name, code, description, is_primary, icon, accent_color)
    values (v_org, 'Software Development', 'DEV', 'Full stack, frontend, backend, mobile, WordPress, QA & DevOps engineering', true, 'Code2', '#008C83')
    returning id into v_dev;
  end if;

  -- 2. Design & Creative (reuse 'Design' or 'Design & Creative')
  select id into v_des from public.departments
  where organization_id = v_org and archived_at is null
    and lower(trim(name)) in ('design & creative', 'design')
  order by case when lower(trim(name)) = 'design & creative' then 0 else 1 end
  limit 1;

  if v_des is not null then
    update public.departments
    set name = 'Design & Creative',
        code = 'DES',
        description = 'UI/UX design, graphic design, branding, video editing & motion graphics',
        is_primary = true,
        icon = 'Palette',
        accent_color = '#7C3AED'
    where id = v_des;
  else
    insert into public.departments (organization_id, name, code, description, is_primary, icon, accent_color)
    values (v_org, 'Design & Creative', 'DES', 'UI/UX design, graphic design, branding, video editing & motion graphics', true, 'Palette', '#7C3AED')
    returning id into v_des;
  end if;

  -- 3. Digital Marketing & Sales (reuse 'Marketing' or 'Digital Marketing & Sales')
  select id into v_mkt from public.departments
  where organization_id = v_org and archived_at is null
    and lower(trim(name)) in ('digital marketing & sales', 'marketing')
  order by case when lower(trim(name)) = 'digital marketing & sales' then 0 else 1 end
  limit 1;

  if v_mkt is not null then
    update public.departments
    set name = 'Digital Marketing & Sales',
        code = 'MKT',
        description = 'Social media management, SEO, paid advertising, sales & business development',
        is_primary = true,
        icon = 'Megaphone',
        accent_color = '#0284C7'
    where id = v_mkt;
  else
    insert into public.departments (organization_id, name, code, description, is_primary, icon, accent_color)
    values (v_org, 'Digital Marketing & Sales', 'MKT', 'Social media management, SEO, paid advertising, sales & business development', true, 'Megaphone', '#0284C7')
    returning id into v_mkt;
  end if;

  -- 4. HR & Corporate Operations (reuse 'Human Resources' or 'HR & Corporate Operations')
  select id into v_hr from public.departments
  where organization_id = v_org and archived_at is null
    and lower(trim(name)) in ('hr & corporate operations', 'human resources')
  order by case when lower(trim(name)) = 'hr & corporate operations' then 0 else 1 end
  limit 1;

  if v_hr is not null then
    update public.departments
    set name = 'HR & Corporate Operations',
        code = 'HR',
        description = 'Human resources, recruitment, office administration & corporate coordination',
        is_primary = true,
        icon = 'Users',
        accent_color = '#0D9488'
    where id = v_hr;
  else
    insert into public.departments (organization_id, name, code, description, is_primary, icon, accent_color)
    values (v_org, 'HR & Corporate Operations', 'HR', 'Human resources, recruitment, office administration & corporate coordination', true, 'Users', '#0D9488')
    returning id into v_hr;
  end if;

  -- Seed suggested teams if no teams exist yet
  if not exists (select 1 from public.teams where organization_id = v_org) then
    insert into public.teams (organization_id, department_id, name, description) values
      (v_org, v_dev, 'Full Stack Development', 'End-to-end web application engineering'),
      (v_org, v_dev, 'Frontend Development', 'React, Next.js & interactive UI engineering'),
      (v_org, v_dev, 'Backend Development', 'APIs, databases & cloud architecture'),
      (v_org, v_dev, 'Mobile App Development', 'iOS, Android & cross-platform apps'),
      (v_org, v_dev, 'WordPress Development', 'Custom themes, plugins & CMS delivery'),
      (v_org, v_dev, 'QA, DevOps & Maintenance', 'Testing, CI/CD, security & reliability'),
      (v_org, v_des, 'UI/UX Design', 'Product design, wireframes & design systems'),
      (v_org, v_des, 'Graphic Design', 'Visual assets, marketing collateral & print'),
      (v_org, v_des, 'Branding', 'Brand identity, guidelines & positioning'),
      (v_org, v_des, 'Video Editing & Motion Graphics', 'Motion design, reels & product videos'),
      (v_org, v_mkt, 'Social Media Management', 'Content calendars & community growth'),
      (v_org, v_mkt, 'SEO', 'Search optimization & organic acquisition'),
      (v_org, v_mkt, 'Paid Advertising', 'Performance campaigns & media buying'),
      (v_org, v_mkt, 'Sales & Lead Generation', 'Outbound, inbound & qualification'),
      (v_org, v_mkt, 'Business Development', 'Partnerships & enterprise accounts'),
      (v_org, v_hr, 'Human Resources', 'People operations, attendance & leave'),
      (v_org, v_hr, 'Recruitment', 'Hiring pipelines & candidate onboarding'),
      (v_org, v_hr, 'Office Administration', 'Facilities, assets & daily operations'),
      (v_org, v_hr, 'Corporate Coordination', 'Executive coordination & compliance');
  end if;
end;
$$;

-- ============================================================================
-- 4. MULTI-ROLE WORKSPACE AUTHORIZATION FIXES
-- ============================================================================
-- Allow executive in workspace_roles as well
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.workspace_roles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%workspace%'
  loop
    execute format('alter table public.workspace_roles drop constraint if exists %I', c.conname);
  end loop;
end;
$$;

alter table public.workspace_roles
  add constraint workspace_roles_workspace_check
  check (workspace in ('executive', 'hr', 'management', 'team', 'staff', 'sales', 'finance'));

alter table public.workspace_roles
  add constraint workspace_roles_dept_scope_check
  check ((workspace = 'team' and department_id is not null) or (workspace <> 'team' and department_id is null));

-- Normalized prolx_can: checks active profile, base role, workspace_roles, and department head / team lead
create or replace function public.prolx_can(p_workspace text, p_org uuid, p_department uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.organizations o on o.id = p_org
    where p.id = auth.uid() and p.status = 'active' and (
      -- Super Admin has executive + operational workspaces (excluding client)
      (o.slug = 'prolx' and p.role = 'admin' and p_workspace in ('executive', 'hr', 'management', 'staff', 'sales', 'finance'))
      -- Legacy base role mapping to staff / client / hr / management
      or (o.slug = 'prolx' and p.role in ('staff', 'hr_manager', 'project_manager', 'team_lead') and p_workspace = 'staff')
      or (o.slug = 'prolx' and p.role = 'client' and p_workspace = 'client')
      -- Explicit workspace_roles grants
      or exists (
        select 1 from public.workspace_roles g
        where g.profile_id = p.id and g.organization_id = o.id and g.workspace = p_workspace
          and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
          and (g.department_id is null or p_department is null or g.department_id = p_department)
          and (g.department_id is null or exists (select 1 from public.departments d where d.id = g.department_id and d.archived_at is null))
      )
      -- Department head / corporate manager / team lead scoped access
      or (p_workspace = 'team' and exists (
        select 1 from public.departments d
        where d.organization_id = o.id and d.archived_at is null
          and (p_department is null or d.id = p_department)
          and (d.head_id = p.id or d.corporate_manager_id = p.id)
      ))
      or (p_workspace = 'team' and exists (
        select 1 from public.teams t
        where t.organization_id = o.id and t.archived_at is null and t.lead_id = p.id
          and (p_department is null or t.department_id = p_department)
      ))
    )
  );
$$;

-- Normalized prolx_workspaces: eliminates duplicate staff badges, respects active status, includes department head & team lead scopes
create or replace function public.prolx_workspaces()
returns table (organization_id uuid, organization_name text, workspace text, department_id uuid)
language sql stable security definer set search_path = '' as $$
  with active_user as (
    select p.id, p.role, o.id as org_id, o.name as org_name
    from public.profiles p
    cross join public.organizations o
    where p.id = auth.uid() and p.status = 'active' and o.slug = 'prolx'
  ),
  raw_grants as (
    -- Admin gets core operational workspaces
    select au.org_id, au.org_name, w.workspace, null::uuid as department_id
    from active_user au
    cross join (values ('executive'), ('hr'), ('management'), ('staff'), ('sales'), ('finance')) as w(workspace)
    where au.role = 'admin'
    union all
    -- Non-client internal roles get staff base workspace
    select au.org_id, au.org_name, 'staff'::text, null::uuid
    from active_user au
    where au.role in ('staff', 'hr_manager', 'project_manager', 'team_lead')
    union all
    -- Client gets client workspace
    select au.org_id, au.org_name, 'client'::text, null::uuid
    from active_user au
    where au.role = 'client'
    union all
    -- Explicit active workspace_roles
    select g.organization_id, o.name, g.workspace, g.department_id
    from public.workspace_roles g
    join public.organizations o on o.id = g.organization_id
    join active_user au on au.id = g.profile_id
    where g.revoked_at is null
      and (g.expires_at is null or g.expires_at > now())
      and (g.department_id is null or exists (select 1 from public.departments d where d.id = g.department_id and d.archived_at is null))
    union all
    -- Department Head / Corporate Manager grants team workspace for their department
    select d.organization_id, o.name, 'team'::text, d.id
    from public.departments d
    join public.organizations o on o.id = d.organization_id
    join active_user au on au.id = d.head_id or au.id = d.corporate_manager_id
    where d.archived_at is null
    union all
    -- Team Lead grants team workspace for their department
    select t.organization_id, o.name, 'team'::text, t.department_id
    from public.teams t
    join public.organizations o on o.id = t.organization_id
    join active_user au on au.id = t.lead_id
    where t.archived_at is null
  )
  select distinct rg.org_id, rg.org_name, rg.workspace, rg.department_id
  from raw_grants rg;
$$;

-- ============================================================================
-- 5. PUBLIC TEAM PROFILES ENHANCEMENTS & SAFE BACKFILL
-- ============================================================================
alter table public.team_members
  add column if not exists publication_status text not null default 'published',
  add column if not exists show_photo boolean not null default true,
  add column if not exists show_designation boolean not null default true,
  add column if not exists show_bio boolean not null default true,
  add column if not exists is_leadership boolean not null default false,
  add column if not exists feature_on_homepage boolean not null default false,
  add column if not exists portfolio_url text,
  add column if not exists department_id uuid references public.departments(id) on delete set null,
  add column if not exists auto_sync_avatar boolean not null default false,
  add column if not exists submitted_by uuid references public.profiles(id) on delete set null,
  add column if not exists approved_by uuid references public.profiles(id) on delete set null,
  add column if not exists approved_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.team_members'::regclass
      and conname = 'team_members_publication_status_check'
  ) then
    alter table public.team_members
      add constraint team_members_publication_status_check
      check (publication_status in ('draft', 'pending_review', 'published', 'hidden', 'archived'));
  end if;
end;
$$;

-- Backfill existing team_members safely
update public.team_members tm
set
  is_leadership = (lower(trim(coalesce(tm.department, ''))) = 'leadership'),
  feature_on_homepage = (
    tm.is_active = true
    and tm.is_visible = true
    and length(trim(coalesce(tm.full_name, ''))) > 0
  ),
  publication_status = case
    when length(trim(coalesce(tm.full_name, ''))) = 0 then 'draft'
    when tm.is_active = false then 'archived'
    when tm.is_visible = false then 'hidden'
    else 'published'
  end;

-- Map existing team_members.department strings to the 4 primary departments where clear
do $$
declare
  v_org uuid;
  v_dev uuid;
  v_des uuid;
  v_mkt uuid;
  v_hr uuid;
begin
  select id into v_org from public.organizations where slug = 'prolx' limit 1;
  select id into v_dev from public.departments where organization_id = v_org and code = 'DEV' limit 1;
  select id into v_des from public.departments where organization_id = v_org and code = 'DES' limit 1;
  select id into v_mkt from public.departments where organization_id = v_org and code = 'MKT' limit 1;
  select id into v_hr from public.departments where organization_id = v_org and code = 'HR' limit 1;

  update public.team_members set department_id = v_dev
  where department_id is null and lower(trim(coalesce(department, ''))) in ('engineering', 'wordpress', 'software development', 'development', 'mobile development');

  update public.team_members set department_id = v_des
  where department_id is null and lower(trim(coalesce(department, ''))) in ('graphic design', 'design', 'ui/ux design', 'design & creative');

  update public.team_members set department_id = v_mkt
  where department_id is null and lower(trim(coalesce(department, ''))) in ('marketing', 'sales', 'digital marketing & sales');

  update public.team_members set department_id = v_hr
  where department_id is null and lower(trim(coalesce(department, ''))) in ('hr', 'human resources', 'hr & corporate operations');
end;
$$;

-- Harden public RLS on team_members: anon can ONLY read published, active, visible profiles
do $$
declare
  pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'team_members' and cmd = 'SELECT'
  loop
    execute format('drop policy if exists %I on public.team_members', pol.policyname);
  end loop;
end;
$$;

create policy team_members_public_read on public.team_members
  for select to anon
  using (publication_status = 'published' and is_active = true and is_visible = true);

create policy team_members_auth_read on public.team_members
  for select to authenticated
  using (
    (publication_status = 'published' and is_active = true and is_visible = true)
    or linked_user_id = auth.uid()
    or exists (
      select 1 from public.organizations o
      where o.slug = 'prolx' and (public.prolx_can('executive', o.id) or public.prolx_can('hr', o.id))
    )
  );

-- ============================================================================
-- 6. MESSAGING ENHANCEMENTS, SCOPED CONTACTS & TRANSACTIONAL GROUP CREATION
-- ============================================================================
alter table public.prolx_conversations
  add column if not exists description text,
  add column if not exists avatar_url text,
  add column if not exists announcements_only boolean not null default false,
  add column if not exists archived_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

alter table public.prolx_conversation_members
  add column if not exists role text not null default 'member',
  add column if not exists removed_at timestamptz,
  add column if not exists last_read_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.prolx_conversation_members'::regclass
      and conname = 'prolx_conv_members_role_check'
  ) then
    alter table public.prolx_conversation_members
      add constraint prolx_conv_members_role_check
      check (role in ('owner', 'admin', 'member'));
  end if;
end;
$$;

-- Backfill creator as owner
update public.prolx_conversation_members cm
set role = 'owner'
from public.prolx_conversations c
where cm.conversation_id = c.id
  and cm.profile_id = c.created_by
  and cm.role = 'member';

alter table public.prolx_messages
  add column if not exists reply_to_id uuid references public.prolx_messages(id) on delete set null,
  add column if not exists attachment_url text,
  add column if not exists attachment_name text,
  add column if not exists attachment_type text;

-- Scoped messaging contact discovery RPC (backend-enforced!)
create or replace function public.prolx_messaging_contacts(p_org uuid, p_workspace text, p_search text default '')
returns table (
  id uuid,
  full_name text,
  email text,
  avatar_url text,
  designation text,
  department_id uuid,
  department_name text,
  role_label text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_q text := '%' || left(coalesce(trim(p_search), ''), 100) || '%';
begin
  perform public.prolx_require(p_workspace, p_org);

  return query
  with my_emp as (
    select e.department_id, e.manager_id
    from public.employees e
    where e.profile_id = v_uid and e.organization_id = p_org
  ),
  my_teams as (
    select tm.team_id from public.team_memberships tm where tm.profile_id = v_uid
  ),
  my_projects as (
    select distinct t.project_id
    from public.tasks t
    where t.organization_id = p_org and t.assignee_id = v_uid
  ),
  managed_depts as (
    select d.id from public.departments d
    where d.organization_id = p_org and d.archived_at is null
      and (d.head_id = v_uid or d.corporate_manager_id = v_uid)
    union
    select wr.department_id from public.workspace_roles wr
    where wr.profile_id = v_uid and wr.organization_id = p_org and wr.workspace = 'team'
      and wr.department_id is not null and wr.revoked_at is null and (wr.expires_at is null or wr.expires_at > now())
  )
  select
    p.id,
    coalesce(nullif(trim(p.full_name), ''), p.email, 'User') as full_name,
    p.email,
    p.avatar_url,
    coalesce(e.designation, p.designation) as designation,
    e.department_id,
    d.name as department_name,
    case p.role
      when 'admin' then 'CEO / Super Admin'
      when 'hr_manager' then 'Human Resources'
      when 'project_manager' then 'Corporate Management'
      when 'team_lead' then 'Department Head'
      when 'client' then 'Client'
      else 'Employee / Staff'
    end as role_label
  from public.profiles p
  left join public.employees e on e.profile_id = p.id and e.organization_id = p_org
  left join public.departments d on d.id = e.department_id
  where p.id <> v_uid
    and p.status = 'active'
    and (
      coalesce(p.full_name, '') ilike v_q
      or coalesce(p.email, '') ilike v_q
      or coalesce(e.designation, p.designation, '') ilike v_q
    )
    and (
      -- Executive & HR can contact active internal employees (not clients)
      (p_workspace in ('executive', 'hr') and p.role <> 'client')
      -- Management can contact active internal employees
      or (p_workspace = 'management' and p.role <> 'client')
      -- Department Head / Team Lead: department/team members + managers + HR + executives
      or (p_workspace = 'team' and p.role <> 'client' and (
        e.department_id in (select id from managed_depts)
        or exists (select 1 from public.team_memberships tm2 where tm2.profile_id = p.id and tm2.team_id in (select team_id from my_teams))
        or p.role in ('admin', 'hr_manager', 'project_manager')
        or exists (select 1 from public.workspace_roles wr where wr.profile_id = p.id and wr.organization_id = p_org and wr.workspace in ('executive', 'hr', 'management') and wr.revoked_at is null)
      ))
      -- Staff: teammates, same department, reporting manager, dept head, HR, project collaborators
      or (p_workspace = 'staff' and p.role <> 'client' and (
        (e.department_id is not null and e.department_id = (select department_id from my_emp))
        or p.id = (select manager_id from my_emp)
        or exists (select 1 from public.team_memberships tm2 where tm2.profile_id = p.id and tm2.team_id in (select team_id from my_teams))
        or exists (select 1 from public.departments d2 where d2.id = (select department_id from my_emp) and (d2.head_id = p.id or d2.corporate_manager_id = p.id))
        or p.role in ('hr_manager')
        or exists (select 1 from public.workspace_roles wr where wr.profile_id = p.id and wr.organization_id = p_org and wr.workspace = 'hr' and wr.revoked_at is null)
        or exists (select 1 from public.tasks t2 where t2.assignee_id = p.id and t2.project_id in (select project_id from my_projects))
      ))
      -- Clients: ONLY account managers, project managers, executives & support contacts
      or (p_workspace = 'client' and p.role <> 'client' and (
        p.role in ('admin', 'project_manager')
        or exists (select 1 from public.workspace_roles wr where wr.profile_id = p.id and wr.organization_id = p_org and wr.workspace in ('executive', 'management', 'sales') and wr.revoked_at is null)
      ))
      -- Sales & Finance: internal colleagues
      or (p_workspace in ('sales', 'finance') and p.role <> 'client')
    )
  order by full_name asc
  limit 50;
end;
$$;
revoke all on function public.prolx_messaging_contacts(uuid, text, text) from public, anon, authenticated;
grant execute on function public.prolx_messaging_contacts(uuid, text, text) to authenticated;

-- Transactional group / conversation creation RPC
create or replace function public.prolx_create_group_conversation(
  p_org uuid,
  p_workspace text,
  p_title text,
  p_kind text,
  p_member_ids uuid[] default '{}',
  p_department_id uuid default null,
  p_project_id uuid default null,
  p_description text default null,
  p_announcements_only boolean default false
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_conv_id uuid;
  v_kind text := coalesce(nullif(trim(p_kind), ''), 'group');
  v_title text := trim(coalesce(p_title, ''));
  v_member uuid;
  v_allowed_count integer;
  v_distinct_ids uuid[];
begin
  perform public.prolx_require(p_workspace, p_org);

  if length(v_title) < 1 or length(v_title) > 160 then
    raise exception 'Conversation title must be between 1 and 160 characters' using errcode = '22023';
  end if;

  if v_kind not in ('direct', 'group', 'department', 'project', 'client') then
    raise exception 'Invalid conversation kind' using errcode = '22023';
  end if;

  -- Staff & Clients cannot create multi-person groups by default
  if v_kind in ('group', 'department', 'project') and p_workspace in ('staff', 'client') then
    raise exception 'You do not have permission to create groups from this workspace' using errcode = '42501';
  end if;

  -- Deduplicate requested member IDs (excluding self)
  select coalesce(array_agg(distinct x), '{}')
  into v_distinct_ids
  from unnest(coalesce(p_member_ids, '{}')) as x
  where x is not null and x <> v_uid;

  -- Validate every selected member is an authorized contact
  if array_length(v_distinct_ids, 1) is not null then
    select count(*)
    into v_allowed_count
    from public.prolx_messaging_contacts(p_org, p_workspace, '') c
    where c.id = any(v_distinct_ids);

    if v_allowed_count <> array_length(v_distinct_ids, 1) then
      raise exception 'One or more selected participants are outside your authorized messaging scope' using errcode = '42501';
    end if;
  end if;

  insert into public.prolx_conversations (
    organization_id, title, kind, department_id, project_id, created_by, description, announcements_only
  )
  values (
    p_org, v_title, v_kind, p_department_id, p_project_id, v_uid, nullif(trim(coalesce(p_description, '')), ''), coalesce(p_announcements_only, false)
  )
  returning id into v_conv_id;

  -- Add creator as owner
  insert into public.prolx_conversation_members (conversation_id, profile_id, role)
  values (v_conv_id, v_uid, 'owner')
  on conflict (conversation_id, profile_id) do update set role = 'owner', removed_at = null;

  -- Add validated participants as members
  if array_length(v_distinct_ids, 1) is not null then
    foreach v_member in array v_distinct_ids loop
      insert into public.prolx_conversation_members (conversation_id, profile_id, role)
      values (v_conv_id, v_member, 'member')
      on conflict (conversation_id, profile_id) do update set removed_at = null;
    end loop;
  end if;

  return v_conv_id;
end;
$$;
revoke all on function public.prolx_create_group_conversation(uuid, text, text, text, uuid[], uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.prolx_create_group_conversation(uuid, text, text, text, uuid[], uuid, uuid, text, boolean) to authenticated;

-- Update prolx_conversations to exclude removed members & archived convs and include unread count + member count
drop function if exists public.prolx_conversations(uuid);
create or replace function public.prolx_conversations(p_org uuid)
returns table (
  id uuid,
  title text,
  kind text,
  description text,
  announcements_only boolean,
  department_id uuid,
  project_id uuid,
  last_message text,
  updated_at timestamptz,
  member_count bigint,
  unread_count bigint,
  my_role text
)
language sql stable security definer set search_path = '' as $$
  select
    c.id,
    c.title,
    c.kind,
    c.description,
    c.announcements_only,
    c.department_id,
    c.project_id,
    (select m.body from public.prolx_messages m where m.conversation_id = c.id order by m.created_at desc limit 1) as last_message,
    coalesce((select max(m.created_at) from public.prolx_messages m where m.conversation_id = c.id), c.created_at) as updated_at,
    (select count(*) from public.prolx_conversation_members cm2 where cm2.conversation_id = c.id and cm2.removed_at is null) as member_count,
    (select count(*) from public.prolx_messages m2
     where m2.conversation_id = c.id
       and m2.sender_id <> auth.uid()
       and m2.created_at > coalesce(cm.last_read_at, '1970-01-01'::timestamptz)) as unread_count,
    cm.role as my_role
  from public.prolx_conversations c
  join public.prolx_conversation_members cm
    on cm.conversation_id = c.id and cm.profile_id = auth.uid() and cm.removed_at is null
  where c.organization_id = p_org
    and c.archived_at is null
  order by updated_at desc
  limit 50;
$$;
revoke all on function public.prolx_conversations(uuid) from public, anon, authenticated;
grant execute on function public.prolx_conversations(uuid) to authenticated;

-- Update prolx_messages to enforce active membership (removed_at is null) & return sender_id, avatar_url, reply_to_id, attachment
drop function if exists public.prolx_messages(uuid, uuid);
create or replace function public.prolx_messages(p_org uuid, p_conversation uuid)
returns table (
  id uuid,
  sender_id uuid,
  sender_name text,
  sender_avatar text,
  body text,
  reply_to_id uuid,
  attachment_url text,
  attachment_name text,
  is_own boolean,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.prolx_conversations c
    join public.prolx_conversation_members cm on cm.conversation_id = c.id
    where c.id = p_conversation and c.organization_id = p_org
      and cm.profile_id = auth.uid() and cm.removed_at is null
  ) then
    raise exception 'Conversation access denied' using errcode = '42501';
  end if;

  return query
    select
      m.id,
      m.sender_id,
      coalesce(nullif(trim(p.full_name), ''), p.email, 'User'),
      p.avatar_url,
      m.body,
      m.reply_to_id,
      m.attachment_url,
      m.attachment_name,
      m.sender_id = auth.uid(),
      m.created_at
    from public.prolx_messages m
    join public.profiles p on p.id = m.sender_id
    where m.conversation_id = p_conversation
    order by m.created_at asc
    limit 100;
end;
$$;
revoke all on function public.prolx_messages(uuid, uuid) from public, anon, authenticated;
grant execute on function public.prolx_messages(uuid, uuid) to authenticated;

-- Update prolx_send_message to enforce active membership & announcements_only
create or replace function public.prolx_send_message(p_org uuid, p_conversation uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_conv public.prolx_conversations;
  v_member public.prolx_conversation_members;
  msg_id uuid;
begin
  select * into v_conv from public.prolx_conversations where id = p_conversation and organization_id = p_org and archived_at is null;
  if not found then
    raise exception 'Conversation not found or archived' using errcode = '42501';
  end if;

  select * into v_member from public.prolx_conversation_members
  where conversation_id = p_conversation and profile_id = auth.uid() and removed_at is null;
  if not found then
    raise exception 'Conversation access denied' using errcode = '42501';
  end if;

  if v_conv.announcements_only and v_member.role not in ('owner', 'admin') then
    raise exception 'Only group administrators can post in announcements-only channels' using errcode = '42501';
  end if;

  insert into public.prolx_messages (organization_id, conversation_id, sender_id, body)
  values (p_org, p_conversation, auth.uid(), trim(p_body)) returning id into msg_id;

  update public.prolx_conversations set updated_at = now() where id = p_conversation;
  update public.prolx_conversation_members set last_read_at = now() where conversation_id = p_conversation and profile_id = auth.uid();

  insert into public.prolx_in_app_notifications (organization_id, recipient_id, title, body, category)
  select p_org, cm.profile_id, 'New message in ' || v_conv.title, left(trim(p_body), 120), 'system'
  from public.prolx_conversation_members cm
  where cm.conversation_id = p_conversation and cm.profile_id <> auth.uid() and cm.removed_at is null;

  return msg_id;
end;
$$;

-- Group member management & read receipt RPCs
create or replace function public.prolx_manage_group_member(
  p_org uuid,
  p_workspace text,
  p_conversation uuid,
  p_action text,
  p_profile uuid default null,
  p_role text default 'member'
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_actor public.prolx_conversation_members;
  v_conv public.prolx_conversations;
begin
  perform public.prolx_require(p_workspace, p_org);
  select * into v_conv from public.prolx_conversations where id = p_conversation and organization_id = p_org;
  if not found then raise exception 'Conversation not found' using errcode = 'P0002'; end if;

  select * into v_actor from public.prolx_conversation_members
  where conversation_id = p_conversation and profile_id = v_uid and removed_at is null;
  if not found then raise exception 'Not a member of this conversation' using errcode = '42501'; end if;

  if p_action = 'leave' then
    update public.prolx_conversation_members set removed_at = now() where conversation_id = p_conversation and profile_id = v_uid;
    return;
  end if;

  if v_actor.role not in ('owner', 'admin') and p_workspace <> 'executive' then
    raise exception 'Only group owners or administrators can manage members' using errcode = '42501';
  end if;

  if p_action = 'add' and p_profile is not null then
    if not exists (select 1 from public.prolx_messaging_contacts(p_org, p_workspace, '') c where c.id = p_profile) then
      raise exception 'Target user is outside your authorized messaging scope' using errcode = '42501';
    end if;
    insert into public.prolx_conversation_members (conversation_id, profile_id, role)
    values (p_conversation, p_profile, coalesce(p_role, 'member'))
    on conflict (conversation_id, profile_id) do update set removed_at = null, role = coalesce(p_role, 'member');
  elsif p_action = 'remove' and p_profile is not null then
    if p_profile = v_conv.created_by then
      raise exception 'Cannot remove the group owner' using errcode = '42501';
    end if;
    update public.prolx_conversation_members set removed_at = now() where conversation_id = p_conversation and profile_id = p_profile;
  elsif p_action = 'role' and p_profile is not null then
    update public.prolx_conversation_members set role = p_role where conversation_id = p_conversation and profile_id = p_profile and removed_at is null;
  elsif p_action = 'archive' then
    update public.prolx_conversations set archived_at = now() where id = p_conversation;
  end if;
end;
$$;
revoke all on function public.prolx_manage_group_member(uuid, text, uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_manage_group_member(uuid, text, uuid, text, uuid, text) to authenticated;

create or replace function public.prolx_mark_conversation_read(p_org uuid, p_conversation uuid)
returns void language sql security definer set search_path = '' as $$
  update public.prolx_conversation_members cm
  set last_read_at = now()
  from public.prolx_conversations c
  where cm.conversation_id = c.id
    and c.organization_id = p_org
    and cm.conversation_id = p_conversation
    and cm.profile_id = auth.uid()
    and cm.removed_at is null;
$$;
revoke all on function public.prolx_mark_conversation_read(uuid, uuid) from public, anon, authenticated;
grant execute on function public.prolx_mark_conversation_read(uuid, uuid) to authenticated;

-- ============================================================================
-- 7. CENTRALIZED PEOPLE DIRECTORY, STATS & LIFECYCLE RPCs
-- ============================================================================
create or replace function public.prolx_people_directory(
  p_org uuid,
  p_workspace text,
  p_tab text default 'active',
  p_search text default '',
  p_department uuid default null,
  p_role text default null,
  p_status text default null,
  p_offset integer default 0,
  p_limit integer default 25
)
returns table (
  id uuid,
  full_name text,
  email text,
  role text,
  status text,
  employee_code text,
  department_id uuid,
  department_name text,
  designation text,
  avatar_url text,
  joining_date date,
  manager_id uuid,
  manager_name text,
  employment_type text,
  employment_status text,
  work_arrangement text,
  office_id uuid,
  phone text,
  public_status text,
  public_visible boolean,
  is_leadership boolean,
  feature_on_homepage boolean,
  workspaces text[],
  team_names text[],
  total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := '%' || left(coalesce(trim(p_search), ''), 100) || '%';
begin
  if p_workspace not in ('executive', 'hr') then
    raise exception 'People directory access denied' using errcode = '42501';
  end if;
  perform public.prolx_require(p_workspace, p_org);

  return query
  with filtered as (
    select
      p.id,
      p.full_name,
      p.email,
      p.role,
      p.status,
      coalesce(e.employee_code, p.employee_id) as employee_code,
      e.department_id,
      d.name as department_name,
      coalesce(e.designation, p.designation) as designation,
      p.avatar_url,
      coalesce(e.joining_date, p.joining_date::date, p.date_of_joining::date) as joining_date,
      e.manager_id,
      mgr.full_name as manager_name,
      coalesce(e.employment_type, p.employment_type, 'full_time') as employment_type,
      coalesce(e.employment_status, 'active') as employment_status,
      coalesce(e.work_arrangement, 'onsite') as work_arrangement,
      e.office_id,
      p.phone,
      coalesce(tm.publication_status, 'none') as public_status,
      coalesce(tm.publication_status = 'published' and tm.is_visible = true and tm.is_active = true, false) as public_visible,
      coalesce(tm.is_leadership, false) as is_leadership,
      coalesce(tm.feature_on_homepage, false) as feature_on_homepage,
      coalesce((
        select array_agg(distinct wr.workspace order by wr.workspace)
        from public.workspace_roles wr
        where wr.profile_id = p.id and wr.organization_id = p_org
          and wr.revoked_at is null and (wr.expires_at is null or wr.expires_at > now())
      ), '{}'::text[]) as workspaces,
      coalesce((
        select array_agg(distinct t.name order by t.name)
        from public.team_memberships tmem
        join public.teams t on t.id = tmem.team_id and t.archived_at is null
        where tmem.profile_id = p.id
      ), '{}'::text[]) as team_names
    from public.profiles p
    left join public.employees e on e.profile_id = p.id and e.organization_id = p_org
    left join public.departments d on d.id = e.department_id
    left join public.profiles mgr on mgr.id = e.manager_id
    left join public.team_members tm on tm.linked_user_id = p.id
    where
      -- Tab filtering
      (
        (p_tab = 'active' and p.status = 'active' and p.role <> 'client')
        or (p_tab = 'pending' and p.status = 'pending')
        or (p_tab = 'invited' and p.status = 'invited')
        or (p_tab = 'suspended' and p.status in ('suspended', 'rejected'))
        or (p_tab = 'former' and p.status = 'archived')
        or (p_tab = 'clients' and p.role = 'client')
        or (p_tab = 'public_team' and (tm.id is not null or (p.status = 'active' and p.role <> 'client')))
        or (p_tab in ('all', 'overview'))
      )
      -- Search across name, email, employee ID, department, designation, role
      and (
        v_q = '%%'
        or coalesce(p.full_name, '') ilike v_q
        or coalesce(p.email, '') ilike v_q
        or coalesce(e.employee_code, p.employee_id, '') ilike v_q
        or coalesce(d.name, '') ilike v_q
        or coalesce(e.designation, p.designation, '') ilike v_q
        or coalesce(p.role, '') ilike v_q
      )
      -- Filters
      and (p_department is null or e.department_id = p_department)
      and (p_status is null or p_status = '' or p.status = p_status)
      and (
        p_role is null or p_role = ''
        or p.role = p_role
        or exists (
          select 1 from public.workspace_roles wr2
          where wr2.profile_id = p.id and wr2.organization_id = p_org and wr2.workspace = p_role
            and wr2.revoked_at is null and (wr2.expires_at is null or wr2.expires_at > now())
        )
      )
  )
  select f.*, count(*) over() as total_count
  from filtered f
  order by f.full_name nulls last, f.id
  limit greatest(1, least(100, coalesce(p_limit, 25)))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;
revoke all on function public.prolx_people_directory(uuid, text, text, text, uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.prolx_people_directory(uuid, text, text, text, uuid, text, text, integer, integer) to authenticated;

commit;

