begin;

create table if not exists public.leave_types (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  name text not null check (length(trim(name)) between 1 and 80),
  tracks_balance boolean not null,
  unique (organization_id, id)
);

alter table public.leave_types
  add column if not exists organization_id uuid references public.organizations,
  add column if not exists name text,
  add column if not exists tracks_balance boolean not null default true;

update public.leave_types
set organization_id = (select id from public.organizations where slug = 'prolx')
where organization_id is null;

alter table public.leave_types
  alter column organization_id set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'leave_types'
      and c.contype = 'u'
      and (
        select array_agg(a.attname::text order by k.ord)
        from unnest(c.conkey) with ordinality as k(attnum, ord)
        join pg_attribute a on a.attrelid = t.oid and a.attnum = k.attnum
      ) = array['organization_id', 'id']
  ) then
    alter table public.leave_types
      add constraint leave_types_organization_id_id_key unique (organization_id, id);
  end if;
end;
$$;

create unique index if not exists leave_types_name on public.leave_types (organization_id, lower(trim(name)));

create table if not exists public.leave_balances (
  organization_id uuid not null references public.organizations,
  profile_id uuid not null references public.employees (profile_id),
  leave_type_id uuid not null,
  available_hours numeric(8,2) not null check (available_hours >= 0),
  primary key (organization_id, profile_id, leave_type_id),
  foreign key (organization_id, leave_type_id) references public.leave_types (organization_id, id)
);

alter table public.leave_balances
  add column if not exists organization_id uuid references public.organizations,
  add column if not exists profile_id uuid references public.employees (profile_id),
  add column if not exists leave_type_id uuid,
  add column if not exists available_hours numeric(8,2) not null default 0;

update public.leave_balances
set organization_id = (select id from public.organizations where slug = 'prolx')
where organization_id is null;

alter table public.leave_balances
  alter column organization_id set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'leave_balances'
      and c.contype = 'f'
      and c.conname = 'leave_balances_organization_id_leave_type_id_fkey'
  ) then
    alter table public.leave_balances
      add constraint leave_balances_organization_id_leave_type_id_fkey
      foreign key (organization_id, leave_type_id) references public.leave_types (organization_id, id);
  end if;
end;
$$;

create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  profile_id uuid not null references public.employees (profile_id),
  leave_type_id uuid not null,
  starts_on date not null,
  ends_on date not null,
  hours numeric(8,2) not null check (hours > 0 and hours <= 744),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles on delete restrict,
  foreign key (organization_id, leave_type_id) references public.leave_types (organization_id, id),
  check (ends_on >= starts_on and ends_on - starts_on <= 92 and hours <= (ends_on - starts_on + 1) * 24)
);

alter table public.leave_requests
  add column if not exists organization_id uuid references public.organizations,
  add column if not exists profile_id uuid references public.employees (profile_id),
  add column if not exists leave_type_id uuid,
  add column if not exists starts_on date,
  add column if not exists ends_on date,
  add column if not exists hours numeric(8,2),
  add column if not exists status text not null default 'pending',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references public.profiles on delete restrict;

update public.leave_requests
set organization_id = (select id from public.organizations where slug = 'prolx')
where organization_id is null;

alter table public.leave_requests
  alter column organization_id set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'leave_requests'
      and c.contype = 'f'
      and c.conname = 'leave_requests_organization_id_leave_type_id_fkey'
  ) then
    alter table public.leave_requests
      add constraint leave_requests_organization_id_leave_type_id_fkey
      foreign key (organization_id, leave_type_id) references public.leave_types (organization_id, id);
  end if;
end;
$$;

create index if not exists leave_requests_scope on public.leave_requests (organization_id, created_at desc, id);
create index if not exists leave_requests_dates on public.leave_requests (organization_id, profile_id, starts_on, ends_on) where status in ('pending', 'approved');

alter table public.leave_types enable row level security;
alter table public.leave_balances enable row level security;
alter table public.leave_requests enable row level security;
revoke all on public.leave_types, public.leave_balances, public.leave_requests from public, anon, authenticated;

create function public.prolx_leave_types(p_org uuid, p_workspace text)
returns table (id uuid, name text, tracks_balance boolean, available_hours numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('staff','hr','executive') then raise exception 'Leave access denied' using errcode = '42501'; end if;
  return query select t.id, t.name, t.tracks_balance,
    case when t.tracks_balance and p_workspace = 'staff' then coalesce(b.available_hours, 0) end
  from public.leave_types t left join public.leave_balances b on b.organization_id = t.organization_id
    and b.leave_type_id = t.id and b.profile_id = auth.uid() and p_workspace = 'staff'
  where t.organization_id = p_org order by t.name;
end;
$$;

create function public.prolx_leave_requests(p_org uuid, p_workspace text, p_offset integer)
returns table (id uuid, employee text, is_own boolean, leave_type text, starts_on date, ends_on date, hours numeric, status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('staff','hr','executive') then raise exception 'Leave access denied' using errcode = '42501'; end if;
  return query select r.id, p.full_name, r.profile_id = auth.uid(), t.name, r.starts_on, r.ends_on, r.hours, r.status
  from public.leave_requests r join public.leave_types t on t.id = r.leave_type_id join public.profiles p on p.id = r.profile_id
  where r.organization_id = p_org and (p_workspace <> 'staff' or r.profile_id = auth.uid())
  order by r.created_at desc, r.id limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

create function public.prolx_create_leave_type(p_org uuid, p_workspace text, p_name text, p_tracks boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr','executive') then raise exception 'Leave configuration denied' using errcode = '42501'; end if;
  insert into public.leave_types (organization_id, name, tracks_balance) values (p_org, trim(p_name), p_tracks) returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'leave_type', result_id::text, jsonb_build_object('tracks_balance', p_tracks));
  return result_id;
end;
$$;

create function public.prolx_credit_leave(p_org uuid, p_workspace text, p_employee uuid, p_type uuid, p_hours numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr','executive') or p_employee = auth.uid() then raise exception 'Leave balance management denied' using errcode = '42501'; end if;
  if p_hours is null or p_hours <= 0 or p_hours > 744 or p_hours <> round(p_hours, 2)
    or not exists (select 1 from public.leave_types t where t.id = p_type and t.organization_id = p_org and t.tracks_balance)
    or not exists (select 1 from public.employees e join public.profiles p on p.id = e.profile_id where e.profile_id = p_employee and e.organization_id = p_org and p.status = 'active') then
    raise exception 'Select an eligible employee, leave type and credit amount' using errcode = '22023';
  end if;
  insert into public.leave_balances (organization_id, profile_id, leave_type_id, available_hours) values (p_org, p_employee, p_type, p_hours)
    on conflict (organization_id, profile_id, leave_type_id) do update set available_hours = leave_balances.available_hours + excluded.available_hours;
  perform public.prolx_audit(p_org, p_workspace, 'credit', 'leave_balance', p_employee::text, jsonb_build_object('leave_type', p_type, 'hours', p_hours));
end;
$$;

create function public.prolx_request_leave(p_org uuid, p_type uuid, p_from date, p_to date, p_hours numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); result_id uuid;
begin
  perform public.prolx_require('staff', p_org);
  perform 1 from public.employees e where e.organization_id = p_org and e.profile_id = actor for update;
  if not found then raise exception 'Ask HR to set up your employee record before requesting leave' using errcode = '22023'; end if;
  if p_hours is null or p_hours <= 0 or p_hours > 744 or p_hours <> round(p_hours, 2)
    or p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 or p_hours > (p_to - p_from + 1) * 24 then
    raise exception 'Check the dates and requested hours' using errcode = '22023';
  end if;
  if exists (select 1 from public.leave_requests r where r.organization_id = p_org and r.profile_id = actor
    and r.status in ('pending','approved') and r.starts_on <= p_to and r.ends_on >= p_from) then
    raise exception 'These dates overlap a pending or approved leave request' using errcode = '22023';
  end if;
  insert into public.leave_requests (organization_id, profile_id, leave_type_id, starts_on, ends_on, hours)
    values (p_org, actor, p_type, p_from, p_to, p_hours) returning id into result_id;
  perform public.prolx_audit(p_org, 'staff', 'request', 'leave_request', result_id::text);
  return result_id;
end;
$$;

create function public.prolx_review_leave(p_org uuid, p_workspace text, p_id uuid, p_outcome text)
returns void language plpgsql security definer set search_path = '' as $$
declare request public.leave_requests;
begin
  perform public.prolx_require(p_workspace, p_org);
  select * into request from public.leave_requests r where r.organization_id = p_org and r.id = p_id for update;
  if not found or p_outcome is null or not (
    (p_workspace = 'staff' and request.profile_id = auth.uid() and p_outcome = 'withdrawn')
    or (p_workspace in ('executive','hr') and request.profile_id <> auth.uid() and p_outcome in ('approved','rejected'))
  ) then raise exception 'Leave review denied' using errcode = '42501'; end if;
  if request.status <> 'pending' then raise exception 'This leave request has already been resolved' using errcode = '22023'; end if;
  if p_outcome = 'approved' and exists (select 1 from public.leave_types t where t.id = request.leave_type_id and t.tracks_balance) then
    update public.leave_balances b set available_hours = b.available_hours - request.hours
      where b.organization_id = p_org and b.profile_id = request.profile_id and b.leave_type_id = request.leave_type_id and b.available_hours >= request.hours;
    if not found then raise exception 'The employee has insufficient leave balance' using errcode = '22023'; end if;
  end if;
  update public.leave_requests r set status = p_outcome, reviewed_by = auth.uid(), reviewed_at = now() where r.id = p_id;
  perform public.prolx_audit(p_org, p_workspace, p_outcome, 'leave_request', p_id::text, jsonb_build_object('before',request.status,'after',p_outcome));
end;
$$;

revoke all on function public.prolx_leave_types(uuid, text), public.prolx_leave_requests(uuid, text, integer),
  public.prolx_create_leave_type(uuid, text, text, boolean), public.prolx_credit_leave(uuid, text, uuid, uuid, numeric),
  public.prolx_request_leave(uuid, uuid, date, date, numeric), public.prolx_review_leave(uuid, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.prolx_leave_types(uuid, text), public.prolx_leave_requests(uuid, text, integer),
  public.prolx_create_leave_type(uuid, text, text, boolean), public.prolx_credit_leave(uuid, text, uuid, uuid, numeric),
  public.prolx_request_leave(uuid, uuid, date, date, numeric), public.prolx_review_leave(uuid, text, uuid, text) to authenticated;

commit;
