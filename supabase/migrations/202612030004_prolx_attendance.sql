begin;

alter table public.attendance add column engine_version smallint not null default 1 check (engine_version in (1, 2));
create unique index attendance_single_open_v2 on public.attendance (user_id)
  where engine_version = 2 and check_in is not null and check_out is null;

create table public.attendance_events (
  id uuid primary key,
  organization_id uuid not null references public.organizations,
  attendance_id uuid not null references public.attendance on delete restrict,
  profile_id uuid not null references public.profiles on delete restrict,
  event_type text not null check (event_type in ('check_in','check_out','start_break','end_break')),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);

create table public.break_sessions (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid not null references public.attendance on delete restrict,
  started_at timestamptz not null,
  ended_at timestamptz,
  break_type text not null check (break_type in ('lunch', 'prayer', 'personal')),
  check (ended_at >= started_at)
);
create unique index attendance_one_open_break on public.break_sessions (attendance_id) where ended_at is null;
create index attendance_break_history on public.break_sessions (attendance_id, started_at);

alter table public.attendance_events enable row level security;
alter table public.break_sessions enable row level security;
revoke all on public.attendance_events, public.break_sessions from public, anon, authenticated;

create function public.prolx_guard_attendance()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op <> 'INSERT' and old.engine_version = 2 then
      raise exception 'Prolx OS attendance requires an audited server operation' using errcode = '42501';
    end if;
    if tg_op <> 'DELETE' then
      if not pg_try_advisory_xact_lock(hashtextextended(new.user_id::text, 604)) then
        raise exception 'An attendance operation is in progress. Please try again.' using errcode = '40001';
      end if;
      if new.engine_version = 2 or (new.check_in is not null and new.check_out is null and exists (
        select 1 from public.attendance a where a.user_id = new.user_id and a.engine_version = 2
          and a.check_in is not null and a.check_out is null
      )) then
        raise exception 'Use the Prolx OS attendance workspace to manage this session' using errcode = '42501';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger attendance_prolx_guard before insert or update or delete on public.attendance
  for each row execute function public.prolx_guard_attendance();

create function public.prolx_record_attendance(p_org uuid, p_event uuid, p_type text, p_break text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  event_time timestamptz;
  business_day date;
  entry public.attendance;
  receipt public.attendance_events;
  current_break public.break_sessions;
  attendance_id uuid;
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

  select * into entry from public.attendance a where a.user_id = actor and a.check_in is not null and a.check_out is null
    order by a.date desc, a.id limit 1 for update;
  if found and entry.engine_version <> 2 then
    raise exception 'Close or reconcile your open legacy attendance session first' using errcode = '22023';
  end if;

  if p_type = 'check_in' then
    if entry.id is not null then raise exception 'You already have an open session' using errcode = '22023'; end if;
    select * into entry from public.attendance a where a.user_id = actor and a.date = business_day for update;
    if found and entry.engine_version <> 2 then
      raise exception 'This business day has an existing legacy record. Ask HR to review it.' using errcode = '22023';
    end if;
    if entry.id is null then
      insert into public.attendance (user_id, date, check_in, status, created_by, sessions, engine_version, tracking_status)
      values (actor, business_day, event_time, 'present', actor,
        jsonb_build_array(jsonb_build_object('check_in', event_time, 'check_out', null)), 2, 'Manual') returning id into attendance_id;
    else
      update public.attendance set check_out = null, checkout_reason = null, tracking_status = 'Manual',
        sessions = entry.sessions || jsonb_build_array(jsonb_build_object('check_in', event_time, 'check_out', null))
        where id = entry.id returning id into attendance_id;
    end if;
  else
    if entry.id is null then raise exception 'No open attendance session' using errcode = '22023'; end if;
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
        if current_break.id is not null then update public.break_sessions set ended_at = event_time where id = current_break.id; end if;
        update public.attendance set check_out = event_time, checkout_reason = 'Employee checkout', tracking_status = 'Checked Out',
          sessions = jsonb_set(entry.sessions, array[(jsonb_array_length(entry.sessions)-1)::text, 'check_out'], to_jsonb(event_time))
          where id = entry.id;
    end case;
  end if;

  insert into public.attendance_events (id, organization_id, attendance_id, profile_id, event_type, occurred_at)
    values (p_event, p_org, attendance_id, actor, p_type, event_time);
  return attendance_id;
end;
$$;

create function public.prolx_attendance(p_org uuid, p_workspace text, p_offset integer)
returns table (id uuid, employee text, business_date date, check_in timestamptz, check_out timestamptz, engine_version smallint,
  on_break boolean, recorded_minutes numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('staff','hr','executive') or not exists (select 1 from public.organizations o where o.id = p_org and o.slug = 'prolx') then
    raise exception 'Attendance access denied' using errcode = '42501';
  end if;
  return query select a.id, coalesce(nullif(p.full_name, ''), 'Employee'), a.date, a.check_in, a.check_out, a.engine_version,
    coalesce(b.is_open, false), case when a.engine_version = 2 then
      greatest(0, floor((coalesce(s.seconds, 0) - coalesce(b.seconds, 0)) / 60)) end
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
  where p_workspace <> 'staff' or a.user_id = auth.uid()
  order by case when p_workspace = 'staff' and a.check_in is not null and a.check_out is null then 0 else 1 end,
    a.date desc, a.id limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

revoke all on function public.prolx_record_attendance(uuid, uuid, text, text), public.prolx_attendance(uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.prolx_record_attendance(uuid, uuid, text, text), public.prolx_attendance(uuid, text, integer) to authenticated;

commit;
