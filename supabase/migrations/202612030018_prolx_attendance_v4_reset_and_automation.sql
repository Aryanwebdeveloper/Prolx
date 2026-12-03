begin;

-- ============================================================================
-- PROLX OS — Complete Attendance System Reset, Reengineering & Automation
-- Safe, non-destructive archival + commencement policy + HR manual/bulk
-- attendance + commencement-aware automatic absence engine + active timer fix.
-- ============================================================================

-- 1. Attendance Policies (Super Admin configurable commencement & automation)
create table if not exists public.attendance_policies (
  organization_id uuid primary key references public.organizations on delete cascade,
  attendance_enabled boolean not null default true,
  commencement_date date not null default '2026-12-03',
  commencement_at timestamptz not null default '2026-12-03T00:00:00+05:00',
  reset_generation integer not null default 1 check (reset_generation >= 1),
  auto_absence_enabled boolean not null default true,
  absence_grace_minutes integer not null default 60 check (absence_grace_minutes between 0 and 720),
  late_grace_minutes integer not null default 15 check (late_grace_minutes between 0 and 180),
  half_day_minutes integer not null default 240 check (half_day_minutes between 60 and 720),
  auto_checkin_enabled boolean not null default false,
  auto_checkout_enabled boolean not null default false,
  gps_verification_required boolean not null default false,
  entry_radius_m integer not null default 150 check (entry_radius_m between 25 and 1000),
  exit_radius_m integer not null default 200 check (exit_radius_m between 50 and 1500),
  gps_accuracy_m integer not null default 50 check (gps_accuracy_m between 5 and 500),
  offline_enabled boolean not null default true,
  manual_hr_enabled boolean not null default true,
  correction_window_days integer not null default 14 check (correction_window_days between 1 and 90),
  locked_before_date date,
  updated_by uuid references public.profiles on delete set null,
  updated_at timestamptz not null default now(),
  check (exit_radius_m > entry_radius_m)
);

alter table public.attendance_policies enable row level security;
revoke all on public.attendance_policies from public, anon, authenticated;

insert into public.attendance_policies (organization_id)
select id from public.organizations where slug = 'prolx'
on conflict (organization_id) do nothing;

-- 2. Extend public.attendance & break_sessions for v4 state machine & safe archival
alter table public.attendance
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references public.profiles on delete set null,
  add column if not exists reset_generation integer not null default 1,
  add column if not exists work_mode text not null default 'office',
  add column if not exists auto_marked boolean not null default false,
  add column if not exists absence_reason text,
  add column if not exists corrected_by uuid references public.profiles on delete set null,
  add column if not exists corrected_at timestamptz,
  add column if not exists correction_reason text,
  add column if not exists previous_status text;

alter table public.attendance_events
  add column if not exists reset_generation integer not null default 1,
  add column if not exists quarantined boolean not null default false;

alter table public.break_sessions
  add column if not exists is_paid boolean not null default false;

create index if not exists attendance_active_by_date
  on public.attendance (date desc, user_id)
  where archived_at is null;

-- Update single-open-session index so archived rows never block fresh check-ins
drop index if exists public.attendance_single_open_v2;
create unique index attendance_single_open_v2
  on public.attendance (user_id)
  where archived_at is null and engine_version = 2 and check_in is not null and check_out is null;

-- 3. Secure Archive Backup Table (preserves all historical records without deletion)
create table if not exists public.attendance_archive (
  id uuid primary key default gen_random_uuid(),
  original_attendance_id uuid not null,
  organization_id uuid references public.organizations on delete set null,
  user_id uuid not null,
  business_date date not null,
  check_in timestamptz,
  check_out timestamptz,
  status text,
  tracking_status text,
  engine_version smallint,
  total_minutes integer,
  sessions jsonb,
  notes text,
  reset_generation integer not null default 1,
  archive_reason text not null default 'Attendance period reset',
  archived_by uuid references public.profiles on delete set null,
  archived_at timestamptz not null default now(),
  unique (original_attendance_id, reset_generation)
);

alter table public.attendance_archive enable row level security;
revoke all on public.attendance_archive from public, anon, authenticated;

-- 4. Policy Read/Update RPCs
create or replace function public.prolx_get_attendance_policy(p_org uuid, p_workspace text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  pol public.attendance_policies;
begin
  perform public.prolx_require(p_workspace, p_org);
  select * into pol from public.attendance_policies where organization_id = p_org;
  if not found then
    return jsonb_build_object(
      'organization_id', p_org,
      'attendance_enabled', true,
      'commencement_date', '2026-12-03',
      'reset_generation', 1,
      'auto_absence_enabled', true,
      'absence_grace_minutes', 60,
      'late_grace_minutes', 15,
      'half_day_minutes', 240,
      'entry_radius_m', 150,
      'exit_radius_m', 200,
      'gps_accuracy_m', 50,
      'offline_enabled', true,
      'manual_hr_enabled', true,
      'correction_window_days', 14
    );
  end if;
  return to_jsonb(pol);
end;
$$;
revoke all on function public.prolx_get_attendance_policy(uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_get_attendance_policy(uuid, text) to authenticated;

create or replace function public.prolx_update_attendance_policy(
  p_org uuid,
  p_commencement_date date,
  p_auto_absence boolean,
  p_absence_grace integer,
  p_late_grace integer,
  p_half_day_minutes integer,
  p_gps_required boolean,
  p_entry_radius integer,
  p_exit_radius integer,
  p_locked_before date default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.prolx_require('executive', p_org);
  if p_exit_radius <= p_entry_radius then
    raise exception 'Exit radius must be greater than entry radius' using errcode = '22023';
  end if;
  insert into public.attendance_policies (
    organization_id, commencement_date, commencement_at, auto_absence_enabled,
    absence_grace_minutes, late_grace_minutes, half_day_minutes,
    gps_verification_required, entry_radius_m, exit_radius_m, locked_before_date,
    updated_by, updated_at
  ) values (
    p_org, p_commencement_date, (p_commencement_date::text || 'T00:00:00+05:00')::timestamptz,
    coalesce(p_auto_absence, true), greatest(0, p_absence_grace), greatest(0, p_late_grace),
    greatest(60, p_half_day_minutes), coalesce(p_gps_required, false),
    p_entry_radius, p_exit_radius, p_locked_before, auth.uid(), now()
  )
  on conflict (organization_id) do update set
    commencement_date = excluded.commencement_date,
    commencement_at = excluded.commencement_at,
    auto_absence_enabled = excluded.auto_absence_enabled,
    absence_grace_minutes = excluded.absence_grace_minutes,
    late_grace_minutes = excluded.late_grace_minutes,
    half_day_minutes = excluded.half_day_minutes,
    gps_verification_required = excluded.gps_verification_required,
    entry_radius_m = excluded.entry_radius_m,
    exit_radius_m = excluded.exit_radius_m,
    locked_before_date = excluded.locked_before_date,
    updated_by = auth.uid(),
    updated_at = now();

  perform public.prolx_audit(p_org, 'executive', 'update_policy', 'attendance_policy', p_org::text,
    jsonb_build_object('commencement_date', p_commencement_date, 'auto_absence', p_auto_absence));
end;
$$;
revoke all on function public.prolx_update_attendance_policy(uuid, date, boolean, integer, integer, integer, boolean, integer, integer, date) from public, anon, authenticated;
grant execute on function public.prolx_update_attendance_policy(uuid, date, boolean, integer, integer, integer, boolean, integer, integer, date) to authenticated;

-- 5. Controlled Safe Attendance Reset & Archival RPC (Super Admin only, idempotent, non-destructive)
create or replace function public.prolx_execute_attendance_reset(
  p_org uuid,
  p_commencement_date date default '2026-12-03',
  p_preserve_today boolean default true,
  p_reason text default 'Official fresh attendance period commencement'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  today_pkt date := (now() at time zone 'Asia/Karachi')::date;
  next_gen integer;
  archived_count integer := 0;
begin
  perform public.prolx_require('executive', p_org);

  insert into public.attendance_policies (organization_id, commencement_date, commencement_at)
  values (p_org, p_commencement_date, (p_commencement_date::text || 'T00:00:00+05:00')::timestamptz)
  on conflict (organization_id) do nothing;

  select reset_generation + 1 into next_gen
  from public.attendance_policies where organization_id = p_org for update;

  -- Back up all currently unarchived legacy or pre-commencement records into attendance_archive
  insert into public.attendance_archive (
    original_attendance_id, organization_id, user_id, business_date, check_in, check_out,
    status, tracking_status, engine_version, total_minutes, sessions, notes,
    reset_generation, archive_reason, archived_by
  )
  select
    a.id, p_org, a.user_id, a.date, a.check_in, a.check_out,
    a.status, a.tracking_status, a.engine_version, a.total_minutes, a.sessions, a.notes,
    next_gen, coalesce(nullif(trim(p_reason), ''), 'Attendance period reset'), actor
  from public.attendance a
  where a.archived_at is null
    and (
      a.date < p_commencement_date
      or a.engine_version = 1
      or (not p_preserve_today and a.date <= today_pkt)
    )
  on conflict (original_attendance_id, reset_generation) do nothing;

  -- Mark those rows archived so they never appear in active dashboards or block check-in
  update public.attendance a
  set
    archived_at = now(),
    archived_by = actor,
    reset_generation = next_gen
  where a.archived_at is null
    and (
      a.date < p_commencement_date
      or a.engine_version = 1
      or (not p_preserve_today and a.date <= today_pkt)
    );
  get diagnostics archived_count = row_count;

  -- Quarantine any prior-generation attendance events
  update public.attendance_events ae
  set quarantined = true
  where ae.organization_id = p_org
    and ae.reset_generation < next_gen
    and ae.attendance_id in (select id from public.attendance where archived_at is not null);

  update public.attendance_policies
  set
    commencement_date = p_commencement_date,
    commencement_at = (p_commencement_date::text || 'T00:00:00+05:00')::timestamptz,
    reset_generation = next_gen,
    updated_by = actor,
    updated_at = now()
  where organization_id = p_org;

  perform public.prolx_audit(p_org, 'executive', 'attendance_reset', 'attendance_policy', p_org::text,
    jsonb_build_object('commencement_date', p_commencement_date, 'archived_count', archived_count, 'reset_generation', next_gen));

  return jsonb_build_object(
    'status', 'reset_completed',
    'commencement_date', p_commencement_date,
    'reset_generation', next_gen,
    'archived_count', archived_count
  );
end;
$$;
revoke all on function public.prolx_execute_attendance_reset(uuid, date, boolean, text) from public, anon, authenticated;
grant execute on function public.prolx_execute_attendance_reset(uuid, date, boolean, text) to authenticated;

-- 6. Archived Attendance Read RPC (Executive-only historical audit access)
create or replace function public.prolx_archived_attendance(p_org uuid, p_offset integer default 0)
returns table (
  id uuid,
  employee text,
  business_date date,
  check_in timestamptz,
  check_out timestamptz,
  status text,
  total_minutes integer,
  reset_generation integer,
  archived_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require('executive', p_org);
  return query
    select aa.id, coalesce(nullif(trim(p.full_name), ''), p.email, 'Employee'),
      aa.business_date, aa.check_in, aa.check_out, aa.status, aa.total_minutes, aa.reset_generation, aa.archived_at
    from public.attendance_archive aa
    left join public.profiles p on p.id = aa.user_id
    where aa.organization_id = p_org
    order by aa.business_date desc, aa.archived_at desc
    limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;
revoke all on function public.prolx_archived_attendance(uuid, integer) from public, anon, authenticated;
grant execute on function public.prolx_archived_attendance(uuid, integer) to authenticated;

-- 7. Repaired Active Attendance Engine (prolx_record_attendance)
--    - Ignores archived / engine_version=1 rows so legacy sessions never block check-in
--    - Computes & stores authoritative total_minutes on checkout
--    - Rejects stale reset-generation offline events
create or replace function public.prolx_record_attendance(p_org uuid, p_event uuid, p_type text, p_break text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  event_time timestamptz;
  business_day date;
  entry public.attendance;
  receipt public.attendance_events;
  current_break public.break_sessions;
  pol public.attendance_policies;
  attendance_id uuid;
  computed_minutes integer := 0;
  break_seconds numeric := 0;
  session_seconds numeric := 0;
  wfh_active boolean := false;
begin
  perform public.prolx_require('staff', p_org);
  if p_event is null or p_type is null or p_type not in ('check_in','check_out','start_break','end_break') then
    raise exception 'Invalid attendance event' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_org and o.slug = 'prolx') then
    raise exception 'Attendance workspace is unavailable' using errcode = '42501';
  end if;

  select * into pol from public.attendance_policies where organization_id = p_org;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 604));

  select * into receipt from public.attendance_events where id = p_event;
  if found then
    if receipt.quarantined then
      raise exception 'Stale attendance event from archived period' using errcode = '22023';
    end if;
    if (receipt.profile_id, receipt.organization_id, receipt.event_type) is distinct from (actor, p_org, p_type) then
      raise exception 'Attendance event identifier is already in use' using errcode = '22023';
    end if;
    return receipt.attendance_id;
  end if;

  event_time := clock_timestamp();
  select (event_time at time zone coalesce(o.timezone, 'Asia/Karachi'))::date into business_day from public.organizations o where o.id = p_org;

  -- Check for an active non-archived v2 open session
  select * into entry from public.attendance a
  where a.user_id = actor and a.archived_at is null and a.engine_version = 2
    and a.check_in is not null and a.check_out is null
  order by a.date desc, a.id limit 1 for update;

  -- Check if employee has an approved WFH / remote location active today
  select exists (
    select 1 from public.work_location_requests wlr
    where wlr.organization_id = p_org and wlr.profile_id = actor and wlr.status = 'approved'
      and business_day >= wlr.starts_on and (wlr.ends_on is null or business_day <= wlr.ends_on)
  ) into wfh_active;

  if p_type = 'check_in' then
    if entry.id is not null then
      raise exception 'You already have an open session' using errcode = '22023';
    end if;

    select * into entry from public.attendance a
    where a.user_id = actor and a.date = business_day and a.archived_at is null
    for update;

    if entry.id is null or entry.engine_version = 1 then
      -- Archive any non-archived v1 placeholder on today's date if present
      if entry.id is not null and entry.engine_version = 1 then
        update public.attendance set archived_at = now() where id = entry.id;
      end if;
      insert into public.attendance (
        user_id, date, check_in, status, created_by, sessions, engine_version,
        tracking_status, work_mode, reset_generation, total_minutes
      )
      values (
        actor, business_day, event_time, 'present', actor,
        jsonb_build_array(jsonb_build_object('check_in', event_time, 'check_out', null)),
        2, case when wfh_active then 'Working From Home' else 'Checked In' end,
        case when wfh_active then 'wfh' else 'office' end,
        coalesce(pol.reset_generation, 1), 0
      ) returning id into attendance_id;
    else
      update public.attendance set
        check_in = coalesce(check_in, event_time),
        check_out = null,
        checkout_reason = null,
        status = case when status = 'absent' then 'present' else status end,
        tracking_status = case when wfh_active then 'Working From Home' else 'Checked In' end,
        work_mode = case when wfh_active then 'wfh' else work_mode end,
        sessions = coalesce(entry.sessions, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('check_in', event_time, 'check_out', null))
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
        insert into public.break_sessions (attendance_id, started_at, break_type, is_paid)
        values (entry.id, event_time, p_break, false);
        update public.attendance set tracking_status = 'On Break' where id = entry.id;

      when 'end_break' then
        if current_break.id is null then raise exception 'No open break' using errcode = '22023'; end if;
        update public.break_sessions set ended_at = event_time where id = current_break.id;
        update public.attendance set tracking_status = case when work_mode = 'wfh' then 'Working From Home' else 'Checked In' end where id = entry.id;

      when 'check_out' then
        if current_break.id is not null then
          update public.break_sessions set ended_at = event_time where id = current_break.id;
        end if;

        update public.attendance
        set
          check_out = event_time,
          checkout_reason = 'Employee checkout',
          tracking_status = 'Checked Out',
          sessions = jsonb_set(
            coalesce(entry.sessions, jsonb_build_array(jsonb_build_object('check_in', entry.check_in, 'check_out', null))),
            array[(greatest(0, jsonb_array_length(coalesce(entry.sessions, '[{"check_in":null}]'::jsonb)) - 1))::text, 'check_out'],
            to_jsonb(event_time)
          )
        where id = entry.id
        returning * into entry;

        -- Compute authoritative net working minutes (closed sessions minus unpaid breaks)
        select coalesce(sum(extract(epoch from ((item->>'check_out')::timestamptz - (item->>'check_in')::timestamptz))), 0)
        into session_seconds
        from jsonb_array_elements(coalesce(entry.sessions, '[]'::jsonb)) item
        where item->>'check_in' is not null and item->>'check_out' is not null;

        select coalesce(sum(extract(epoch from (coalesce(b.ended_at, event_time) - b.started_at))), 0)
        into break_seconds
        from public.break_sessions b
        where b.attendance_id = entry.id and coalesce(b.is_paid, false) = false;

        computed_minutes := greatest(0, floor((session_seconds - break_seconds) / 60))::integer;
        update public.attendance set total_minutes = computed_minutes where id = entry.id;
    end case;
  end if;

  insert into public.attendance_events (id, organization_id, attendance_id, profile_id, event_type, occurred_at, reset_generation)
  values (p_event, p_org, attendance_id, actor, p_type, event_time, coalesce(pol.reset_generation, 1));
  return attendance_id;
end;
$$;

-- 8. Active Attendance Queries (exclude archived records & respect commencement_date)
create or replace function public.prolx_attendance(p_org uuid, p_workspace text, p_offset integer)
returns table (id uuid, employee text, business_date date, check_in timestamptz, check_out timestamptz, engine_version smallint,
  on_break boolean, recorded_minutes numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  commence date := '2026-12-03';
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('staff','hr','executive') or not exists (select 1 from public.organizations o where o.id = p_org and o.slug = 'prolx') then
    raise exception 'Attendance access denied' using errcode = '42501';
  end if;
  select coalesce(ap.commencement_date, '2026-12-03') into commence from public.attendance_policies ap where ap.organization_id = p_org;

  return query select a.id, coalesce(nullif(trim(p.full_name), ''), p.email, 'Employee'), a.date, a.check_in, a.check_out, a.engine_version,
    coalesce(b.is_open, false),
    coalesce(a.total_minutes::numeric, case when a.check_in is not null and a.check_out is not null
      then greatest(0, floor((coalesce(s.seconds, 0) - coalesce(b.seconds, 0)) / 60))
      else 0 end)
  from public.attendance a join public.profiles p on p.id = a.user_id
  left join lateral (
    select sum(extract(epoch from ((item->>'check_out')::timestamptz - (item->>'check_in')::timestamptz))) seconds
    from jsonb_array_elements(case when a.engine_version = 2 then coalesce(a.sessions, '[]'::jsonb) else '[]'::jsonb end) item
    where item->>'check_in' is not null and item->>'check_out' is not null
  ) s on true
  left join lateral (
    select bool_or(ended_at is null) is_open,
      coalesce(sum(extract(epoch from (ended_at - started_at))) filter (where ended_at is not null and coalesce(is_paid, false) = false), 0) seconds
    from public.break_sessions where attendance_id = a.id
  ) b on true
  where a.archived_at is null
    and a.date >= commence
    and (p_workspace <> 'staff' or a.user_id = auth.uid())
  order by a.date desc, a.id limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;

drop function if exists public.prolx_legacy_attendance_queue(uuid, text, integer);
create or replace function public.prolx_legacy_attendance_queue(p_org uuid, p_workspace text, p_offset integer default 0)
returns table (
  id uuid,
  profile_id uuid,
  employee text,
  business_date date,
  check_in timestamptz,
  tracking_status text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.prolx_require(p_workspace, p_org);
  return query
    select a.id, a.user_id, coalesce(nullif(trim(p.full_name), ''), p.email, 'Employee'),
      a.date, a.check_in, a.tracking_status
    from public.attendance a
    join public.profiles p on p.id = a.user_id
    where a.archived_at is null
      and a.engine_version = 1
      and a.check_in is not null
      and a.check_out is null
      and a.reconciled_at is null
      and (p_workspace in ('executive', 'hr') or a.user_id = auth.uid())
    order by a.date desc, a.check_in desc
    limit 26 offset greatest(0, coalesce(p_offset, 0));
end;
$$;
revoke all on function public.prolx_legacy_attendance_queue(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.prolx_legacy_attendance_queue(uuid, text, integer) to authenticated;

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
  commence date := '2026-12-03';
begin
  perform public.prolx_require(p_workspace, p_org);
  select coalesce(ap.commencement_date, '2026-12-03') into commence from public.attendance_policies ap where ap.organization_id = p_org;
  month_start := greatest(month_start, commence);

  return query
    select
      e.profile_id,
      coalesce(nullif(trim(p.full_name), ''), p.email, 'Employee') as employee,
      count(a.id) filter (where a.status in ('present', 'half_day')) as present_days,
      count(a.id) filter (where a.status = 'late') as late_days,
      count(a.id) filter (where a.status = 'absent') as absent_days,
      coalesce((
        select sum(lr.hours) from public.leave_requests lr
        where lr.organization_id = p_org and lr.profile_id = e.profile_id
          and lr.status = 'approved' and lr.starts_on <= month_end and lr.ends_on >= month_start
      ), 0)::numeric as approved_leave_hours,
      coalesce(sum(coalesce(a.total_minutes, 0)), 0)::bigint as recorded_minutes
    from public.employees e
    join public.profiles p on p.id = e.profile_id
    left join public.attendance a
      on a.user_id = e.profile_id
      and a.archived_at is null
      and a.date between month_start and month_end
    where e.organization_id = p_org
      and p.status = 'active'
      and e.employment_status in ('active', 'probation')
      and (p_workspace in ('executive', 'hr', 'management') or e.profile_id = auth.uid())
    group by e.profile_id, p.full_name, p.email
    order by employee;
end;
$$;

-- 9. Update prolx_staff_overview so it excludes archived attendance & computes closed break minutes accurately
create or replace function public.prolx_staff_overview(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  today_pkt date := (now() at time zone 'Asia/Karachi')::date;
  commence date := '2026-12-03';
  month_start date := date_trunc('month', today_pkt)::date;
  month_end date := (date_trunc('month', today_pkt) + interval '1 month - 1 day')::date;
  week_start date := today_pkt - 6;
  today_att jsonb;
  unresolved_count integer;
  open_break jsonb;
  closed_break_seconds integer := 0;
  weekly_hours jsonb;
  monthly_stats jsonb;
  leave_summary jsonb;
  upcoming_holidays jsonb;
  my_tasks jsonb;
  unread_notifs integer;
  schedule_info jsonb;
begin
  perform public.prolx_require('staff', p_org);
  select coalesce(ap.commencement_date, '2026-12-03') into commence from public.attendance_policies ap where ap.organization_id = p_org;
  month_start := greatest(month_start, commence);
  week_start := greatest(week_start, commence);

  select jsonb_build_object(
    'id', a.id,
    'date', a.date,
    'check_in', a.check_in,
    'check_out', a.check_out,
    'status', a.status,
    'tracking_status', a.tracking_status,
    'work_mode', a.work_mode,
    'engine_version', a.engine_version,
    'recorded_minutes', coalesce(a.total_minutes, 0)
  ) into today_att
  from public.attendance a
  where a.user_id = actor and a.date = today_pkt and a.archived_at is null
  limit 1;

  if today_att is not null then
    select jsonb_build_object('id', b.id, 'break_type', b.break_type, 'started_at', b.started_at)
    into open_break
    from public.break_sessions b
    where b.attendance_id = (today_att->>'id')::uuid and b.ended_at is null
    limit 1;

    select coalesce(floor(sum(extract(epoch from (b.ended_at - b.started_at)))), 0)::int
    into closed_break_seconds
    from public.break_sessions b
    where b.attendance_id = (today_att->>'id')::uuid and b.ended_at is not null and coalesce(b.is_paid, false) = false;

    today_att := today_att || jsonb_build_object('closed_break_seconds', closed_break_seconds);
  end if;

  select count(*)::int into unresolved_count
  from public.attendance a
  where a.user_id = actor
    and a.archived_at is null
    and a.engine_version = 1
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
  left join public.attendance a on a.user_id = actor and a.date = d::date and a.archived_at is null;

  select jsonb_build_object(
    'presentDays', count(a.id) filter (where a.status in ('present', 'half_day')),
    'lateDays', count(a.id) filter (where a.status = 'late'),
    'absentDays', count(a.id) filter (where a.status = 'absent'),
    'totalMinutes', coalesce(sum(coalesce(a.total_minutes, 0)), 0)
  ) into monthly_stats
  from public.attendance a
  where a.user_id = actor and a.archived_at is null and a.date between month_start and month_end;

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
    'schedule', schedule_info,
    'commencementDate', commence
  );
end;
$$;

-- 10. HR Manual & Bulk Attendance Marking (with locked-period & audit protection)
create or replace function public.prolx_hr_mark_attendance(
  p_org uuid,
  p_workspace text,
  p_profile uuid,
  p_date date,
  p_status text,
  p_check_in text default null,
  p_check_out text default null,
  p_work_mode text default 'office',
  p_reason text default 'HR manual attendance entry'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  pol public.attendance_policies;
  existing public.attendance;
  in_ts timestamptz;
  out_ts timestamptz;
  mins integer := 0;
  result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then
    raise exception 'HR attendance permission required' using errcode = '42501';
  end if;
  if p_status not in ('present', 'late', 'absent', 'half_day') then
    raise exception 'Invalid attendance status' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Provide a reason (at least 5 characters)' using errcode = '22023';
  end if;

  select * into pol from public.attendance_policies where organization_id = p_org;
  if pol.locked_before_date is not null and p_date <= pol.locked_before_date and p_workspace <> 'executive' then
    raise exception 'Attendance period is locked for payroll. Executive override required.' using errcode = '42501';
  end if;

  if p_check_in is not null and trim(p_check_in) <> '' then
    in_ts := (p_date::text || 'T' || trim(p_check_in) || ':00+05:00')::timestamptz;
  end if;
  if p_check_out is not null and trim(p_check_out) <> '' then
    out_ts := (p_date::text || 'T' || trim(p_check_out) || ':00+05:00')::timestamptz;
  end if;
  if in_ts is not null and out_ts is not null and out_ts >= in_ts then
    mins := floor(extract(epoch from (out_ts - in_ts)) / 60)::integer;
  end if;

  select * into existing from public.attendance
  where user_id = p_profile and date = p_date and archived_at is null
  for update;

  if found then
    update public.attendance set
      previous_status = existing.status,
      status = p_status,
      check_in = coalesce(in_ts, existing.check_in),
      check_out = coalesce(out_ts, existing.check_out),
      total_minutes = case when in_ts is not null and out_ts is not null then mins else existing.total_minutes end,
      work_mode = coalesce(p_work_mode, existing.work_mode),
      tracking_status = case
        when p_status = 'absent' then 'Confirmed Absent'
        when p_work_mode = 'wfh' then 'Working From Home'
        when p_work_mode = 'field' then 'Field Work'
        else 'HR Verified'
      end,
      corrected_by = actor,
      corrected_at = now(),
      correction_reason = trim(p_reason),
      engine_version = 2
    where id = existing.id
    returning id into result_id;
  else
    insert into public.attendance (
      user_id, date, check_in, check_out, status, engine_version,
      tracking_status, work_mode, total_minutes, created_by,
      corrected_by, corrected_at, correction_reason, reset_generation
    ) values (
      p_profile, p_date, in_ts, out_ts, p_status, 2,
      case
        when p_status = 'absent' then 'Confirmed Absent'
        when p_work_mode = 'wfh' then 'Working From Home'
        when p_work_mode = 'field' then 'Field Work'
        else 'HR Verified'
      end,
      coalesce(p_work_mode, 'office'), mins, actor,
      actor, now(), trim(p_reason), coalesce(pol.reset_generation, 1)
    ) returning id into result_id;
  end if;

  perform public.prolx_audit(p_org, p_workspace, 'hr_mark_attendance', 'attendance', result_id::text,
    jsonb_build_object('profile_id', p_profile, 'date', p_date, 'status', p_status, 'reason', trim(p_reason)));
  return result_id;
end;
$$;
revoke all on function public.prolx_hr_mark_attendance(uuid, text, uuid, date, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.prolx_hr_mark_attendance(uuid, text, uuid, date, text, text, text, text, text) to authenticated;

-- 11. Commencement-Aware Automatic Absence Engine (supports dry-run & cron)
create or replace function public.prolx_run_absence_check(
  p_org uuid,
  p_dry_run boolean default false
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pol public.attendance_policies;
  cutoff timestamptz := clock_timestamp();
  today_pkt date := (cutoff at time zone 'Asia/Karachi')::date;
  target_date date := ((cutoff at time zone 'Asia/Karachi')::date - 1);
  iso_day integer := extract(isodow from ((cutoff at time zone 'Asia/Karachi')::date - 1))::integer;
  eligible_count integer := 0;
  marked_count integer := 0;
begin
  select * into pol from public.attendance_policies where organization_id = p_org;
  if pol.organization_id is not null and not pol.auto_absence_enabled then
    return jsonb_build_object('status', 'disabled', 'target_date', target_date, 'eligible', 0, 'marked', 0);
  end if;
  if pol.commencement_date is not null and target_date < pol.commencement_date then
    return jsonb_build_object('status', 'before_commencement', 'target_date', target_date, 'commencement_date', pol.commencement_date, 'eligible', 0, 'marked', 0);
  end if;

  if p_dry_run then
    select count(*)::int into eligible_count
    from public.employees e
    join public.profiles p on p.id = e.profile_id
    where e.organization_id = p_org
      and p.status = 'active'
      and e.employment_status in ('active', 'probation')
      and (e.joining_date is null or e.joining_date <= target_date)
      and exists (
        select 1 from public.work_schedules ws
        where ws.organization_id = e.organization_id and ws.is_default = true and iso_day = any(ws.working_days)
      )
      and not exists (
        select 1 from public.holidays h
        where h.organization_id = e.organization_id and target_date between h.starts_on and h.ends_on
          and (h.office_id is null or h.office_id = e.office_id)
          and (h.department_id is null or h.department_id = e.department_id)
      )
      and not exists (
        select 1 from public.leave_requests lr
        where lr.organization_id = e.organization_id and lr.profile_id = e.profile_id
          and lr.status = 'approved' and target_date between lr.starts_on and lr.ends_on
      )
      and not exists (
        select 1 from public.attendance a where a.user_id = e.profile_id and a.date = target_date and a.archived_at is null
      )
      and not exists (
        select 1 from public.attendance_corrections ac
        where ac.profile_id = e.profile_id and ac.business_date = target_date and ac.status = 'pending'
      );
    return jsonb_build_object('status', 'dry_run', 'target_date', target_date, 'eligible', eligible_count, 'marked', 0);
  end if;

  insert into public.attendance (
    user_id, date, status, engine_version, tracking_status, auto_marked, absence_reason, notes, reset_generation
  )
  select
    e.profile_id, target_date, 'absent', 2, 'Confirmed Absent', true,
    'Missed scheduled shift after reconciliation grace period',
    'Automated schedule reconciliation',
    coalesce(pol.reset_generation, 1)
  from public.employees e
  join public.profiles p on p.id = e.profile_id
  where e.organization_id = p_org
    and p.status = 'active'
    and e.employment_status in ('active', 'probation')
    and (e.joining_date is null or e.joining_date <= target_date)
    and exists (
      select 1 from public.work_schedules ws
      where ws.organization_id = e.organization_id and ws.is_default = true and iso_day = any(ws.working_days)
    )
    and not exists (
      select 1 from public.holidays h
      where h.organization_id = e.organization_id and target_date between h.starts_on and h.ends_on
        and (h.office_id is null or h.office_id = e.office_id)
        and (h.department_id is null or h.department_id = e.department_id)
    )
    and not exists (
      select 1 from public.leave_requests lr
      where lr.organization_id = e.organization_id and lr.profile_id = e.profile_id
        and lr.status = 'approved' and target_date between lr.starts_on and lr.ends_on
    )
    and not exists (
      select 1 from public.attendance a where a.user_id = e.profile_id and a.date = target_date and a.archived_at is null
    )
    and not exists (
      select 1 from public.attendance_corrections ac
      where ac.profile_id = e.profile_id and ac.business_date = target_date and ac.status = 'pending'
    )
  on conflict (user_id, date) do nothing;
  get diagnostics marked_count = row_count;

  -- Notify employees marked absent (idempotent per day)
  insert into public.prolx_in_app_notifications (organization_id, recipient_id, title, body, link)
  select
    p_org, a.user_id,
    'Attendance marked Absent for ' || target_date::text,
    'No attendance record was found for your scheduled shift on ' || target_date::text || '. Submit a correction request if you worked.',
    '/dashboard/workspaces/staff?section=corrections'
  from public.attendance a
  where a.date = target_date and a.archived_at is null and a.auto_marked = true and a.status = 'absent'
    and not exists (
      select 1 from public.prolx_in_app_notifications n
      where n.organization_id = p_org and n.recipient_id = a.user_id
        and n.title = 'Attendance marked Absent for ' || target_date::text
    );

  return jsonb_build_object('status', 'succeeded', 'target_date', target_date, 'marked', marked_count);
end;
$$;
revoke all on function public.prolx_run_absence_check(uuid, boolean) from public, anon, authenticated;
grant execute on function public.prolx_run_absence_check(uuid, boolean) to service_role;

-- Update prolx_run_job('absence-check') to delegate to prolx_run_absence_check per organization
create or replace function public.prolx_run_job(p_job text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  run_id bigint;
  processed integer := 0;
  cutoff timestamptz := clock_timestamp();
  period timestamptz := date_trunc('minute', cutoff);
  org_rec record;
  res jsonb;
begin
  if p_job is null or p_job not in ('attendance-sweep', 'publish-blog', 'absence-check') then
    raise exception 'Unknown job' using errcode = '22023';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended(p_job, 612)) then
    return jsonb_build_object('status', 'locked');
  end if;
  if exists (select 1 from public.job_runs where job_name = p_job and period_start = period and status = 'succeeded') then
    return jsonb_build_object('status', 'already_completed');
  end if;

  insert into public.job_runs (job_name, period_start, status) values (p_job, period, 'running') returning id into run_id;
  begin
    if p_job = 'attendance-sweep' then
      update public.attendance a set tracking_status = 'Offline / Unverified'
      where a.archived_at is null and a.engine_version = 2 and a.check_in is not null and a.check_out is null
        and coalesce(a.last_active_time, a.check_in) <= cutoff - interval '10 minutes'
        and a.tracking_status is distinct from 'Offline / Unverified';
      get diagnostics processed = row_count;
    elsif p_job = 'publish-blog' then
      update public.blog_posts set status = 'Published', published_at = scheduled_at
      where status = 'Scheduled' and scheduled_at <= cutoff;
      get diagnostics processed = row_count;
    elsif p_job = 'absence-check' then
      for org_rec in select id from public.organizations loop
        res := public.prolx_run_absence_check(org_rec.id, false);
        processed := processed + coalesce((res->>'marked')::integer, 0);
      end loop;
    end if;

    update public.job_runs set status = 'succeeded', finished_at = clock_timestamp(), processed_count = processed where id = run_id;
    return jsonb_build_object('status', 'succeeded', 'processed', processed);
  exception when others then
    update public.job_runs set status = 'failed', finished_at = clock_timestamp(), error_code = sqlstate where id = run_id;
    return jsonb_build_object('status', 'failed');
  end;
end;
$$;

commit;

