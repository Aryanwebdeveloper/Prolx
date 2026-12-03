begin;

-- 1. Ensure attendance has checkout_reason and reconciliation audit columns
alter table public.attendance
  add column if not exists checkout_reason text,
  add column if not exists reconciled_at timestamptz,
  add column if not exists reconciled_by uuid references public.profiles (id) on delete set null,
  add column if not exists reconciliation_reason text;

-- 2. Backfill employees for all active non-client roles (admin, staff, hr_manager, project_manager, team_lead)
insert into public.employees (profile_id, organization_id)
select p.id, o.id
from public.profiles p
cross join public.organizations o
where o.slug = 'prolx'
  and p.status = 'active'
  and p.role in ('admin', 'staff', 'hr_manager', 'project_manager', 'team_lead')
on conflict (profile_id) do nothing;

-- Update profile sync trigger so all active non-client roles get an employee record
create or replace function public.prolx_sync_employee_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role in ('admin', 'staff', 'hr_manager', 'project_manager', 'team_lead') and new.status = 'active' then
    insert into public.employees (profile_id, organization_id)
      select new.id, o.id from public.organizations o where o.slug = 'prolx'
      on conflict (profile_id) do nothing;
  end if;
  return new;
end;
$$;

-- 3. Backfill workspace_roles for legacy hr_manager, project_manager, team_lead profiles if an active admin exists
do $$
declare
  prolx_org uuid;
  granter_id uuid;
begin
  select id into prolx_org from public.organizations where slug = 'prolx' limit 1;
  select id into granter_id from public.profiles where role = 'admin' and status = 'active' order by created_at asc limit 1;
  if prolx_org is not null and granter_id is not null then
    insert into public.workspace_roles (organization_id, profile_id, workspace, department_id, granted_by)
    select prolx_org, p.id, 'hr', null, granter_id
    from public.profiles p
    where p.role = 'hr_manager' and p.status = 'active'
      and not exists (
        select 1 from public.workspace_roles wr
        where wr.organization_id = prolx_org and wr.profile_id = p.id and wr.workspace = 'hr' and wr.revoked_at is null
      );

    insert into public.workspace_roles (organization_id, profile_id, workspace, department_id, granted_by)
    select prolx_org, p.id, 'management', null, granter_id
    from public.profiles p
    where p.role = 'project_manager' and p.status = 'active'
      and not exists (
        select 1 from public.workspace_roles wr
        where wr.organization_id = prolx_org and wr.profile_id = p.id and wr.workspace = 'management' and wr.revoked_at is null
      );

    insert into public.workspace_roles (organization_id, profile_id, workspace, department_id, granted_by)
    select prolx_org, p.id, 'team', e.department_id, granter_id
    from public.profiles p
    join public.employees e on e.profile_id = p.id and e.organization_id = prolx_org
    where p.role = 'team_lead' and p.status = 'active' and e.department_id is not null
      and not exists (
        select 1 from public.workspace_roles wr
        where wr.organization_id = prolx_org and wr.profile_id = p.id and wr.workspace = 'team' and wr.department_id = e.department_id and wr.revoked_at is null
      );
  end if;
end;
$$;

-- Update prolx_can and prolx_workspaces so legacy leadership roles also have base staff workspace access
create or replace function public.prolx_can(p_workspace text, p_org uuid, p_department uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.organizations o on o.id = p_org
    where p.id = auth.uid() and p.status = 'active' and (
      (o.slug = 'prolx' and p.role = 'admin' and p_workspace in ('executive', 'hr', 'management', 'team', 'staff', 'sales', 'finance'))
      or (o.slug = 'prolx' and p.role in ('staff', 'hr_manager', 'project_manager', 'team_lead') and p_workspace = 'staff')
      or (o.slug = 'prolx' and p.role = 'client' and p_workspace = 'client')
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
  select o.id, o.name, case when p.role = 'client' then 'client' else 'staff' end, null::uuid
  from public.profiles p cross join public.organizations o
  where p.id = auth.uid() and p.status = 'active' and p.role in ('staff', 'hr_manager', 'project_manager', 'team_lead', 'client') and o.slug = 'prolx'
  union
  select g.organization_id, o.name, g.workspace, g.department_id
  from public.workspace_roles g join public.organizations o on o.id = g.organization_id
  where g.profile_id = auth.uid() and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
    and public.prolx_can(g.workspace, g.organization_id, g.department_id);
$$;

-- 4. Safely backfill legacy leave_requests and leave_balances columns
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'leave_requests' and column_name = 'start_date') then
    execute $q$
      update public.leave_requests
      set
        profile_id = coalesce(profile_id, user_id),
        starts_on = coalesce(starts_on, start_date),
        ends_on = coalesce(ends_on, end_date),
        hours = coalesce(hours, greatest(4, coalesce(total_days, 1) * 8))
      where profile_id is null or starts_on is null or ends_on is null or hours is null
    $q$;
  end if;

  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'leave_balances' and column_name = 'total_days') then
    execute $q$
      update public.leave_balances
      set
        profile_id = coalesce(profile_id, user_id),
        available_hours = greatest(0, coalesce(available_hours, (coalesce(total_days, 0) - coalesce(used_days, 0)) * 8))
      where profile_id is null
    $q$;
  end if;
end;
$$;

-- 5. Safely backfill total_minutes for closed legacy attendance rows without fabricating missing checkouts
update public.attendance a
set total_minutes = greatest(0, floor(extract(epoch from (a.check_out - a.check_in)) / 60))::integer
where a.total_minutes is null
  and a.check_in is not null
  and a.check_out is not null
  and a.check_out >= a.check_in;

-- Flag stale open legacy sessions (prior to today in Asia/Karachi) for HR reconciliation without fabricating checkouts
update public.attendance a
set tracking_status = 'Needs Reconciliation'
where a.engine_version = 1
  and a.check_in is not null
  and a.check_out is null
  and a.reconciled_at is null
  and a.date < (now() at time zone 'Asia/Karachi')::date
  and (a.tracking_status is null or a.tracking_status not in ('Needs Reconciliation', 'Offline / Unverified'));

-- 6. Repair prolx_record_attendance: historical open legacy sessions must NOT block today's check-in!
create or replace function public.prolx_record_attendance(p_org uuid, p_event uuid, p_type text, p_break text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  event_time timestamptz;
  business_day date;
  entry public.attendance;
  receipt public.attendance_events;
  current_break public.break_sessions;
  attendance_id uuid;
  computed_minutes integer;
begin
  perform public.prolx_require('staff', p_org);
  if p_event is null or p_type is null or p_type not in ('check_in','check_out','start_break','end_break') then
    raise exception 'Invalid attendance event' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_org and o.slug = 'prolx') then
    raise exception 'Attendance workspace is unavailable' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 604));
  select * into receipt from public.attendance_events where id = p_event;
  if found then
    if (receipt.profile_id, receipt.organization_id, receipt.event_type) is distinct from (actor, p_org, p_type) then
      raise exception 'Attendance event identifier is already in use' using errcode = '22023';
    end if;
    return receipt.attendance_id;
  end if;
  event_time := clock_timestamp();
  select (event_time at time zone o.timezone)::date into business_day from public.organizations o where o.id = p_org;

  -- Look for an open v2 session OR an open v1 session from today (business_day) only.
  -- Stale historical v1 sessions are isolated in the reconciliation queue and do not block today.
  select * into entry from public.attendance a
  where a.user_id = actor
    and a.check_in is not null
    and a.check_out is null
    and a.reconciled_at is null
    and (a.engine_version = 2 or a.date = business_day)
  order by a.engine_version desc, a.date desc, a.id limit 1 for update;

  if p_type = 'check_in' then
    if entry.id is not null then
      raise exception 'You already have an open session' using errcode = '22023';
    end if;
    select * into entry from public.attendance a where a.user_id = actor and a.date = business_day for update;
    if entry.id is null then
      insert into public.attendance (user_id, date, check_in, status, created_by, sessions, engine_version, tracking_status)
      values (actor, business_day, event_time, 'present', actor,
        jsonb_build_array(jsonb_build_object('check_in', event_time, 'check_out', null)), 2, 'Manual')
      returning id into attendance_id;
    else
      -- Upgrade same-day record to v2 cleanly preserving existing sessions
      update public.attendance
      set check_in = coalesce(entry.check_in, event_time),
          check_out = null,
          checkout_reason = null,
          engine_version = 2,
          tracking_status = 'Manual',
          sessions = coalesce(entry.sessions, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('check_in', event_time, 'check_out', null))
      where id = entry.id returning id into attendance_id;
    end if;
  else
    if entry.id is null then
      raise exception 'No open attendance session for today' using errcode = '22023';
    end if;
    attendance_id := entry.id;
    select * into current_break from public.break_sessions b where b.attendance_id = entry.id and ended_at is null for update;
    case p_type
      when 'start_break' then
        if current_break.id is not null or p_break is null or p_break not in ('lunch','prayer','personal') then
          raise exception 'Choose a break type or end your existing break' using errcode = '22023';
        end if;
        insert into public.break_sessions (attendance_id, started_at, break_type) values (entry.id, event_time, p_break);
      when 'end_break' then
        if current_break.id is null then raise exception 'No open break' using errcode = '22023'; end if;
        update public.break_sessions set ended_at = event_time where id = current_break.id;
      when 'check_out' then
        if current_break.id is not null then
          update public.break_sessions set ended_at = event_time where id = current_break.id;
        end if;
        with updated_sessions as (
          select case
            when entry.sessions is not null and jsonb_array_length(entry.sessions) > 0
              then jsonb_set(entry.sessions, array[(jsonb_array_length(entry.sessions)-1)::text, 'check_out'], to_jsonb(event_time))
            else jsonb_build_array(jsonb_build_object('check_in', entry.check_in, 'check_out', event_time))
          end as sess
        ),
        calc as (
          select greatest(0, floor((
            coalesce((
              select sum(extract(epoch from ((item->>'check_out')::timestamptz - (item->>'check_in')::timestamptz)))
              from updated_sessions, jsonb_array_elements(sess) item
              where item->>'check_out' is not null
            ), extract(epoch from (event_time - entry.check_in)))
            - coalesce((
              select sum(extract(epoch from (b.ended_at - b.started_at)))
              from public.break_sessions b
              where b.attendance_id = entry.id and b.ended_at is not null
            ), 0)
          ) / 60))::integer as mins
        )
        select mins into computed_minutes from calc;

        update public.attendance
        set check_out = event_time,
            checkout_reason = 'Employee checkout',
            engine_version = 2,
            tracking_status = 'Checked Out',
            total_minutes = computed_minutes,
            sessions = case
              when entry.sessions is not null and jsonb_array_length(entry.sessions) > 0
                then jsonb_set(entry.sessions, array[(jsonb_array_length(entry.sessions)-1)::text, 'check_out'], to_jsonb(event_time))
              else jsonb_build_array(jsonb_build_object('check_in', entry.check_in, 'check_out', event_time))
            end
        where id = entry.id;
    end case;
  end if;

  insert into public.attendance_events (id, organization_id, attendance_id, profile_id, event_type, occurred_at)
    values (p_event, p_org, attendance_id, actor, p_type, event_time);
  return attendance_id;
end;
$$;

-- 7. Update prolx_attendance to compute recorded_minutes accurately for both v1 and v2
create or replace function public.prolx_attendance(p_org uuid, p_workspace text, p_offset integer)
returns table (id uuid, employee text, business_date date, check_in timestamptz, check_out timestamptz, engine_version smallint,
  on_break boolean, recorded_minutes numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('staff','hr','executive') or not exists (select 1 from public.organizations o where o.id = p_org and o.slug = 'prolx') then
    raise exception 'Attendance access denied' using errcode = '42501';
  end if;
  return query select a.id, coalesce(nullif(p.full_name, ''), p.email, 'Employee'), a.date, a.check_in, a.check_out, a.engine_version,
    coalesce(b.is_open, false),
    coalesce(
      a.total_minutes::numeric,
      case
        when a.engine_version = 2 then greatest(0, floor((coalesce(s.seconds, 0) - coalesce(b.seconds, 0)) / 60))
        when a.check_in is not null and a.check_out is not null and a.check_out >= a.check_in
          then greatest(0, floor(extract(epoch from (a.check_out - a.check_in)) / 60))
        else null
      end
    )
  from public.attendance a join public.profiles p on p.id = a.user_id
  left join lateral (
    select sum(extract(epoch from ((item->>'check_out')::timestamptz - (item->>'check_in')::timestamptz))) seconds
    from jsonb_array_elements(case when a.engine_version = 2 then a.sessions else '[]'::jsonb end) item
    where item->>'check_out' is not null
  ) s on true
  left join lateral (
    select bool_or(ended_at is null) is_open,
      sum(extract(epoch from (ended_at - started_at))) filter (where exists (
        select 1 from jsonb_array_elements(case when a.engine_version = 2 then a.sessions else '[]'::jsonb end) item
        where (item->>'check_in')::timestamptz <= started_at and (item->>'check_out')::timestamptz >= ended_at
      )) seconds
    from public.break_sessions where attendance_id = a.id
  ) b on true
  where p_workspace in ('hr','executive') or a.user_id = auth.uid()
  order by a.date desc, a.check_in desc nulls last, a.id desc
  limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

-- Richer attendance history RPC with month, status, search filters and break/tracking metadata
create or replace function public.prolx_attendance_history(
  p_org uuid,
  p_workspace text,
  p_year integer default null,
  p_month integer default null,
  p_status text default null,
  p_search text default '',
  p_offset integer default 0
)
returns table (
  id uuid,
  profile_id uuid,
  employee text,
  business_date date,
  check_in timestamptz,
  check_out timestamptz,
  status text,
  tracking_status text,
  engine_version smallint,
  on_break boolean,
  break_minutes numeric,
  recorded_minutes numeric,
  reconciled_at timestamptz,
  correction_status text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  start_day date;
  end_day date;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('staff', 'hr', 'executive', 'management') then
    raise exception 'Attendance access denied' using errcode = '42501';
  end if;
  if p_year is not null and p_month is not null then
    start_day := make_date(p_year, p_month, 1);
    end_day := (start_day + interval '1 month - 1 day')::date;
  end if;
  return query
    select
      a.id,
      a.user_id,
      coalesce(nullif(p.full_name, ''), p.email, 'Employee'),
      a.date,
      a.check_in,
      a.check_out,
      coalesce(a.status, 'present'),
      a.tracking_status,
      a.engine_version,
      coalesce(b.is_open, false),
      coalesce(round(b.seconds / 60.0), 0)::numeric,
      coalesce(
        a.total_minutes::numeric,
        case
          when a.engine_version = 2 then greatest(0, floor((coalesce(s.seconds, 0) - coalesce(b.seconds, 0)) / 60))
          when a.check_in is not null and a.check_out is not null and a.check_out >= a.check_in
            then greatest(0, floor(extract(epoch from (a.check_out - a.check_in)) / 60))
          else null
        end
      ),
      a.reconciled_at,
      (
        select ac.status from public.attendance_corrections ac
        where ac.profile_id = a.user_id and ac.business_date = a.date
        order by ac.created_at desc limit 1
      )
    from public.attendance a
    join public.profiles p on p.id = a.user_id
    left join lateral (
      select sum(extract(epoch from ((item->>'check_out')::timestamptz - (item->>'check_in')::timestamptz))) seconds
      from jsonb_array_elements(coalesce(a.sessions, '[]'::jsonb)) item
      where item->>'check_out' is not null
    ) s on true
    left join lateral (
      select bool_or(ended_at is null) is_open,
        sum(extract(epoch from (ended_at - started_at))) seconds
      from public.break_sessions where attendance_id = a.id
    ) b on true
    where (p_workspace in ('hr', 'executive', 'management') or a.user_id = auth.uid())
      and (start_day is null or (a.date between start_day and end_day))
      and (p_status is null or p_status = '' or a.status = p_status)
      and (
        coalesce(p_search, '') = ''
        or coalesce(p.full_name, '') ilike '%' || left(p_search, 100) || '%'
        or coalesce(p.email, '') ilike '%' || left(p_search, 100) || '%'
      )
    order by a.date desc, a.check_in desc nulls last, a.id desc
    limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;
revoke all on function public.prolx_attendance_history(uuid, text, integer, integer, text, text, integer) from public, anon, authenticated;
grant execute on function public.prolx_attendance_history(uuid, text, integer, integer, text, text, integer) to authenticated;

-- 8. Legacy Attendance Reconciliation Queue & Action RPCs
create or replace function public.prolx_legacy_attendance_queue(p_org uuid, p_workspace text, p_offset integer default 0)
returns table (
  id uuid,
  profile_id uuid,
  employee text,
  business_date date,
  check_in timestamptz,
  tracking_status text,
  status text,
  notes text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  today_pkt date := (now() at time zone 'Asia/Karachi')::date;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr', 'staff') then
    raise exception 'Reconciliation access denied' using errcode = '42501';
  end if;
  return query
    select a.id, a.user_id, coalesce(nullif(p.full_name, ''), p.email, 'Employee'), a.date, a.check_in, a.tracking_status, a.status, a.notes
    from public.attendance a
    join public.profiles p on p.id = a.user_id
    where a.check_in is not null
      and a.check_out is null
      and a.reconciled_at is null
      and a.date < today_pkt
      and (p_workspace in ('executive', 'hr') or a.user_id = auth.uid())
    order by a.date desc, a.check_in desc
    limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;
revoke all on function public.prolx_legacy_attendance_queue(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.prolx_legacy_attendance_queue(uuid, text, integer) to authenticated;

create or replace function public.prolx_reconcile_legacy_attendance(
  p_org uuid,
  p_workspace text,
  p_attendance_id uuid,
  p_action text,
  p_check_out timestamptz default null,
  p_reason text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  rec public.attendance;
  calc_mins integer;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then
    raise exception 'Only HR or Executive can reconcile historical attendance' using errcode = '42501';
  end if;
  if p_action not in ('set_checkout', 'close_invalid') then
    raise exception 'Invalid reconciliation action' using errcode = '22023';
  end if;
  if p_reason is null or length(trim(p_reason)) < 5 then
    raise exception 'Provide a reconciliation reason of at least 5 characters' using errcode = '22023';
  end if;

  select * into rec from public.attendance where id = p_attendance_id for update;
  if not found or rec.check_in is null or rec.check_out is not null then
    raise exception 'Attendance record is not an open historical session' using errcode = '22023';
  end if;

  if p_action = 'set_checkout' then
    if p_check_out is null or p_check_out <= rec.check_in or p_check_out > rec.check_in + interval '24 hours' then
      raise exception 'Checkout timestamp must be after check-in and within 24 hours' using errcode = '22023';
    end if;
    calc_mins := greatest(0, floor(extract(epoch from (p_check_out - rec.check_in)) / 60))::integer;
    update public.attendance
    set check_out = p_check_out,
        total_minutes = calc_mins,
        tracking_status = 'Reconciled',
        checkout_reason = trim(p_reason),
        reconciled_at = now(),
        reconciled_by = auth.uid(),
        reconciliation_reason = trim(p_reason)
    where id = rec.id;
  else
    -- Close invalid open session WITHOUT fabricating a checkout timestamp
    update public.attendance
    set tracking_status = 'Closed (Unresolved)',
        total_minutes = coalesce(rec.total_minutes, 0),
        reconciled_at = now(),
        reconciled_by = auth.uid(),
        reconciliation_reason = trim(p_reason)
    where id = rec.id;
  end if;

  perform public.prolx_audit(p_org, p_workspace, 'reconcile', 'attendance', rec.id::text,
    jsonb_build_object('action', p_action, 'business_date', rec.date, 'reason', trim(p_reason)));
end;
$$;
revoke all on function public.prolx_reconcile_legacy_attendance(uuid, text, uuid, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.prolx_reconcile_legacy_attendance(uuid, text, uuid, text, timestamptz, text) to authenticated;

-- 9. Fix monthly attendance report to count legacy closed attendance minutes accurately
create or replace function public.prolx_attendance_monthly_report(p_org uuid, p_workspace text, p_year integer, p_month integer)
returns table (
  profile_id uuid,
  employee text,
  present_days bigint,
  late_days bigint,
  absent_days bigint,
  approved_leave_hours numeric,
  recorded_minutes bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  month_start date := make_date(p_year, p_month, 1);
  month_end date := (make_date(p_year, p_month, 1) + interval '1 month - 1 day')::date;
begin
  perform public.prolx_require(p_workspace, p_org);
  return query
    select
      e.profile_id,
      coalesce(nullif(p.full_name, ''), p.email, 'Employee') as employee,
      count(a.id) filter (where a.status in ('present', 'half_day')) as present_days,
      count(a.id) filter (where a.status = 'late') as late_days,
      count(a.id) filter (where a.status = 'absent') as absent_days,
      coalesce((
        select sum(lr.hours) from public.leave_requests lr
        where lr.organization_id = p_org and lr.profile_id = e.profile_id
          and lr.status = 'approved' and lr.starts_on <= month_end and lr.ends_on >= month_start
      ), 0)::numeric as approved_leave_hours,
      coalesce(sum(
        coalesce(
          a.total_minutes::bigint,
          case
            when a.check_in is not null and a.check_out is not null and a.check_out >= a.check_in
              then greatest(0, floor(extract(epoch from (a.check_out - a.check_in)) / 60))::bigint
            else 0
          end
        )
      ), 0)::bigint as recorded_minutes
    from public.employees e
    join public.profiles p on p.id = e.profile_id
    left join public.attendance a on a.user_id = e.profile_id and a.date between month_start and month_end
    where e.organization_id = p_org
      and (p_workspace in ('executive', 'hr', 'management') or e.profile_id = auth.uid())
    group by e.profile_id, p.full_name, p.email
    order by employee;
end;
$$;

-- 10. Harden attendance correction validation (minimum 10 char reason, no duplicate pending per date, valid times)
create or replace function public.prolx_request_attendance_correction(
  p_org uuid, p_date date, p_check_in timestamptz, p_check_out timestamptz, p_reason text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid; att_id uuid;
begin
  perform public.prolx_require('staff', p_org);
  if p_reason is null or length(trim(p_reason)) < 10 then
    raise exception 'Please provide a clear reason of at least 10 characters' using errcode = '22023';
  end if;
  if p_check_in is null then
    raise exception 'Proposed check-in time is required' using errcode = '22023';
  end if;
  if p_check_out is not null and p_check_out <= p_check_in then
    raise exception 'Proposed check-out must be after check-in' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.attendance_corrections ac
    where ac.organization_id = p_org and ac.profile_id = auth.uid() and ac.business_date = p_date and ac.status = 'pending'
  ) then
    raise exception 'You already have a pending correction request for this date' using errcode = '22023';
  end if;

  select id into att_id from public.attendance where user_id = auth.uid() and date = p_date limit 1;
  insert into public.attendance_corrections (organization_id, profile_id, attendance_id, business_date, proposed_check_in, proposed_check_out, reason)
  values (p_org, auth.uid(), att_id, p_date, p_check_in, p_check_out, trim(p_reason)) returning id into result_id;
  perform public.prolx_audit(p_org, 'staff', 'request', 'attendance_correction', result_id::text, jsonb_build_object('date', p_date));
  return result_id;
end;
$$;

-- 11. Scoped colleague directory for messaging & team views (no private HR/payroll fields exposed)
create or replace function public.prolx_directory_members(p_org uuid, p_workspace text, p_department uuid default null)
returns table (id uuid, full_name text, designation text, department_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  return query
    select p.id, coalesce(nullif(p.full_name, ''), p.email, 'Team Member'), e.designation, e.department_id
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

-- 12. Staff Overview RPC (real DB-derived data for Staff Home Dashboard)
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
    'project', pr.name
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
