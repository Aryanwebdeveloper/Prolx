-- ============================================================================
-- PROLX OS — INTELLIGENT GEOFENCING ATTENDANCE SYSTEM 3.0
-- Non-destructive upgrade: preserves all existing data, policies, & workspaces.
-- ============================================================================

begin;

-- 1. Extend attendance_policies with Geofence 3.0 & Monitoring Configuration
alter table public.attendance_policies
  drop constraint if exists attendance_policies_exit_radius_m_check,
  add column if not exists auto_location_verification boolean not null default true,
  add column if not exists auto_exit_detection boolean not null default true,
  add column if not exists auto_reentry_detection boolean not null default true,
  add column if not exists auto_pause_on_exit boolean not null default true,
  add column if not exists entry_confirmation_seconds integer not null default 120 check (entry_confirmation_seconds between 0 and 900),
  add column if not exists exit_confirmation_seconds integer not null default 180 check (exit_confirmation_seconds between 0 and 900),
  add column if not exists heartbeat_interval_seconds integer not null default 60 check (heartbeat_interval_seconds between 15 and 300),
  add column if not exists stale_evidence_seconds integer not null default 180 check (stale_evidence_seconds between 60 and 900),
  add column if not exists unverified_warning_seconds integer not null default 600 check (unverified_warning_seconds between 120 and 3600),
  add column if not exists monitoring_start_time time not null default '07:00',
  add column if not exists monitoring_end_time time not null default '22:00',
  add column if not exists overtime_threshold_minutes integer not null default 30 check (overtime_threshold_minutes between 0 and 240),
  add column if not exists overtime_approval_required boolean not null default true,
  add column if not exists evidence_retention_days integer not null default 90 check (evidence_retention_days between 7 and 3650),
  add column if not exists effective_transition_policy text not null default 'first_reliable_outside'
    check (effective_transition_policy in ('first_reliable_outside', 'confirmation_time', 'midpoint')),
  add column if not exists policy_version integer not null default 1;

-- Ensure exit_radius_m >= entry_radius_m (replacing strict > if needed)
do $$
declare
  c_name text;
begin
  for c_name in
    select conname from pg_constraint
    where conrelid = 'public.attendance_policies'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%exit_radius_m > entry_radius_m%'
  loop
    execute format('alter table public.attendance_policies drop constraint %I', c_name);
  end loop;
end $$;

alter table public.attendance_policies
  add constraint attendance_policies_exit_gte_entry check (exit_radius_m >= entry_radius_m);

create table if not exists public.attendance_policy_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  policy_version integer not null,
  snapshot jsonb not null,
  changed_by uuid references public.profiles on delete set null,
  changed_at timestamptz not null default now()
);
alter table public.attendance_policy_versions enable row level security;
revoke all on public.attendance_policy_versions from public, anon, authenticated;

-- 2. Extend public.attendance for independent duration categories & location state
alter table public.attendance
  add column if not exists office_id uuid references public.offices on delete set null,
  add column if not exists work_location_name text,
  add column if not exists location_state text not null default 'Waiting for Location',
  add column if not exists last_verified_at timestamptz,
  add column if not exists last_heartbeat_at timestamptz,
  add column if not exists last_distance_m integer,
  add column if not exists last_accuracy_m integer,
  add column if not exists device_session_id text,
  add column if not exists office_presence_minutes integer not null default 0,
  add column if not exists verified_work_minutes integer not null default 0,
  add column if not exists outside_office_minutes integer not null default 0,
  add column if not exists break_minutes integer not null default 0,
  add column if not exists unverified_minutes integer not null default 0,
  add column if not exists approved_external_minutes integer not null default 0,
  add column if not exists scheduled_minutes integer not null default 480,
  add column if not exists potential_overtime_minutes integer not null default 0,
  add column if not exists approved_overtime_minutes integer not null default 0,
  add column if not exists latest_exit_at timestamptz,
  add column if not exists latest_reentry_at timestamptz,
  add column if not exists policy_version integer not null default 1,
  add column if not exists suspicious_flags jsonb not null default '[]'::jsonb;

create index if not exists attendance_live_open_idx
  on public.attendance (date desc, last_heartbeat_at)
  where archived_at is null and engine_version = 2 and check_in is not null and check_out is null;

-- 3. Authoritative Attendance Intervals Table (non-overlapping presence/outside/unverified/external)
create table if not exists public.attendance_intervals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  attendance_id uuid not null references public.attendance on delete cascade,
  profile_id uuid not null references public.profiles on delete cascade,
  interval_category text not null check (
    interval_category in ('office_presence', 'outside_office', 'unverified', 'remote_work', 'outdoor_duty')
  ),
  started_at timestamptz not null,
  ended_at timestamptz,
  duration_seconds integer,
  verification_state text not null default 'verified',
  work_location_id uuid,
  work_location_name text,
  source text not null default 'auto_geofence' check (
    source in ('manual', 'auto_checkin', 'auto_geofence', 'heartbeat_stale', 'hr_correction', 'offline_sync', 'checkout')
  ),
  last_reliable_inside_at timestamptz,
  first_reliable_outside_at timestamptz,
  transition_confirmed_at timestamptz,
  effective_transition_at timestamptz,
  evidence_confidence text not null default 'high' check (
    evidence_confidence in ('high', 'medium', 'low', 'uncertain', 'hr_verified')
  ),
  policy_version integer not null default 1,
  correction_status text not null default 'none' check (
    correction_status in ('none', 'pending', 'approved', 'rejected')
  ),
  corrected_by uuid references public.profiles on delete set null,
  correction_reason text,
  created_at timestamptz not null default now(),
  check (ended_at is null or ended_at >= started_at)
);

create unique index if not exists attendance_one_open_interval
  on public.attendance_intervals (attendance_id)
  where ended_at is null;

create index if not exists attendance_intervals_att_idx
  on public.attendance_intervals (attendance_id, started_at);

create index if not exists attendance_intervals_profile_idx
  on public.attendance_intervals (organization_id, profile_id, started_at desc);

alter table public.attendance_intervals enable row level security;
revoke all on public.attendance_intervals from public, anon, authenticated;

-- 4. Extend attendance_events for full geofence & timeline auditing
alter table public.attendance_events
  drop constraint if exists attendance_events_event_type_check,
  add column if not exists latitude numeric(9,6),
  add column if not exists longitude numeric(9,6),
  add column if not exists accuracy_m numeric(8,2),
  add column if not exists distance_m numeric(10,2),
  add column if not exists location_state text,
  add column if not exists work_location_id uuid,
  add column if not exists work_location_name text,
  add column if not exists source text not null default 'manual',
  add column if not exists device_session_id text,
  add column if not exists evidence_confidence text,
  add column if not exists effective_at timestamptz,
  add column if not exists confirmed_at timestamptz,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

alter table public.attendance_events
  add constraint attendance_events_event_type_check check (
    event_type in (
      'check_in', 'check_out', 'start_break', 'end_break',
      'auto_check_in', 'office_exit', 'office_reentry',
      'location_unverified', 'location_recovered',
      'remote_start', 'outdoor_start', 'hr_correction', 'heartbeat'
    )
  );

-- 5. Device Session & Latest Verification State (prevents duplicate tab/device writes)
create table if not exists public.attendance_device_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  profile_id uuid not null references public.profiles on delete cascade,
  device_session_id text not null,
  location_state text not null default 'Waiting for Location',
  work_location_name text,
  last_distance_m integer,
  last_accuracy_m integer,
  last_verified_at timestamptz,
  last_seen_at timestamptz not null default now(),
  is_active boolean not null default true,
  unique (organization_id, profile_id, device_session_id)
);
alter table public.attendance_device_sessions enable row level security;
revoke all on public.attendance_device_sessions from public, anon, authenticated;

-- 6. Server-side Haversine helper (WGS-84, metres)
create or replace function public.prolx_haversine_meters(
  lat1 double precision,
  lon1 double precision,
  lat2 double precision,
  lon2 double precision
)
returns double precision
language sql immutable set search_path = '' as $$
  select 2.0 * 6371000.0 * asin(
    least(1.0, sqrt(
      power(sin(radians(lat2 - lat1) / 2.0), 2) +
      cos(radians(lat1)) * cos(radians(lat2)) *
      power(sin(radians(lon2 - lon1) / 2.0), 2)
    ))
  );
$$;

-- 7. Server-side Location Verification against authorized offices & approved WFH/outdoor locations
create or replace function public.prolx_verify_location_server(
  p_org uuid,
  p_profile uuid,
  p_business_date date,
  p_lat double precision,
  p_lng double precision,
  p_accuracy double precision
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  pol public.attendance_policies;
  emp_office_id uuid;
  wfh_rec record;
  off_rec record;
  best_id uuid;
  best_name text;
  best_type text := 'office';
  best_dist double precision := 1e12;
  best_entry integer := 150;
  best_exit integer := 200;
  best_acc integer := 50;
  d double precision;
  acc double precision := coalesce(p_accuracy, 999);
  classification text := 'no_locations';
begin
  select * into pol from public.attendance_policies where organization_id = p_org;
  select office_id into emp_office_id from public.employees where organization_id = p_org and profile_id = p_profile limit 1;

  -- First check approved WFH / client_site / field_work / temporary_remote for today
  for wfh_rec in
    select id, name, location_type, latitude, longitude, entry_radius_m, exit_radius_m
    from public.work_location_requests
    where organization_id = p_org
      and profile_id = p_profile
      and status = 'approved'
      and p_business_date >= starts_on
      and (ends_on is null or p_business_date <= ends_on)
    order by created_at desc
  loop
    if wfh_rec.location_type in ('home', 'temporary_remote') and (wfh_rec.latitude is null or wfh_rec.longitude is null) then
      return jsonb_build_object(
        'verified', true,
        'classification', 'strong_inside',
        'location_id', wfh_rec.id,
        'location_name', wfh_rec.name,
        'location_type', wfh_rec.location_type,
        'work_mode', 'wfh',
        'distance_m', 0,
        'accuracy_m', round(acc),
        'entry_radius_m', wfh_rec.entry_radius_m,
        'exit_radius_m', wfh_rec.exit_radius_m
      );
    end if;
    if wfh_rec.location_type in ('client_site', 'field_work') and (wfh_rec.latitude is null or wfh_rec.longitude is null) then
      return jsonb_build_object(
        'verified', true,
        'classification', 'strong_inside',
        'location_id', wfh_rec.id,
        'location_name', wfh_rec.name,
        'location_type', wfh_rec.location_type,
        'work_mode', 'field',
        'distance_m', 0,
        'accuracy_m', round(acc),
        'entry_radius_m', wfh_rec.entry_radius_m,
        'exit_radius_m', wfh_rec.exit_radius_m
      );
    end if;
    if p_lat is not null and p_lng is not null and wfh_rec.latitude is not null and wfh_rec.longitude is not null then
      d := public.prolx_haversine_meters(p_lat, p_lng, wfh_rec.latitude::double precision, wfh_rec.longitude::double precision);
      if d < best_dist then
        best_dist := d;
        best_id := wfh_rec.id;
        best_name := wfh_rec.name;
        best_type := wfh_rec.location_type;
        best_entry := coalesce(wfh_rec.entry_radius_m, pol.entry_radius_m, 150);
        best_exit := greatest(coalesce(wfh_rec.exit_radius_m, pol.exit_radius_m, 200), best_entry);
        best_acc := coalesce(pol.gps_accuracy_m, 50);
      end if;
    end if;
  end loop;

  -- Check authorized active offices (if employee has specific office_id, prefer it; otherwise all org active offices)
  if p_lat is not null and p_lng is not null then
    for off_rec in
      select id, name, latitude, longitude, entry_radius_m, exit_radius_m, gps_accuracy_m
      from public.offices
      where organization_id = p_org
        and active = true
        and latitude is not null
        and longitude is not null
        and (emp_office_id is null or id = emp_office_id)
    loop
      d := public.prolx_haversine_meters(p_lat, p_lng, off_rec.latitude::double precision, off_rec.longitude::double precision);
      if d < best_dist then
        best_dist := d;
        best_id := off_rec.id;
        best_name := off_rec.name;
        best_type := 'office';
        best_entry := coalesce(off_rec.entry_radius_m, pol.entry_radius_m, 150);
        best_exit := greatest(coalesce(off_rec.exit_radius_m, pol.exit_radius_m, 200), best_entry);
        best_acc := coalesce(off_rec.gps_accuracy_m, pol.gps_accuracy_m, 50);
      end if;
    end loop;
  end if;

  if best_id is null then
    return jsonb_build_object(
      'verified', false,
      'classification', 'no_locations',
      'location_id', null,
      'location_name', null,
      'location_type', 'office',
      'work_mode', 'office',
      'distance_m', null,
      'accuracy_m', case when p_accuracy is not null then round(acc) else null end,
      'entry_radius_m', coalesce(pol.entry_radius_m, 150),
      'exit_radius_m', coalesce(pol.exit_radius_m, 200)
    );
  end if;

  if acc > best_acc then
    classification := 'low_accuracy';
  elsif best_dist + acc <= best_entry then
    classification := 'strong_inside';
  elsif best_dist - acc >= best_exit then
    classification := 'strong_outside';
  else
    classification := 'boundary_uncertain';
  end if;

  return jsonb_build_object(
    'verified', classification = 'strong_inside',
    'classification', classification,
    'location_id', best_id,
    'location_name', best_name,
    'location_type', best_type,
    'work_mode', case
      when best_type in ('home', 'temporary_remote') then 'wfh'
      when best_type in ('client_site', 'field_work') then 'field'
      else 'office'
    end,
    'distance_m', round(best_dist),
    'accuracy_m', round(acc),
    'entry_radius_m', best_entry,
    'exit_radius_m', best_exit
  );
end;
$$;

-- 8. Authoritative Non-Overlapping Working-Hours Recalculation
create or replace function public.prolx_recalculate_attendance_totals(p_attendance_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  att public.attendance;
  cutoff timestamptz;
  office_sec numeric := 0;
  outside_sec numeric := 0;
  unverified_sec numeric := 0;
  remote_sec numeric := 0;
  outdoor_sec numeric := 0;
  break_sec numeric := 0;
  unpaid_break_in_office numeric := 0;
  unpaid_break_in_external numeric := 0;
  verified_work_sec numeric := 0;
  recognized_sec numeric := 0;
  ot_thresh_sec numeric := 1800;
  sched_sec numeric := 28800;
  pot_ot_min integer := 0;
begin
  select * into att from public.attendance where id = p_attendance_id for update;
  if not found or att.check_in is null then
    return;
  end if;

  cutoff := coalesce(att.check_out, clock_timestamp());
  sched_sec := greatest(60, coalesce(att.scheduled_minutes, 480)) * 60;

  select
    coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in))))
      filter (where interval_category = 'office_presence' and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in)), 0),
    coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in))))
      filter (where interval_category = 'outside_office' and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in)), 0),
    coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in))))
      filter (where interval_category = 'unverified' and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in)), 0),
    coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in))))
      filter (where interval_category = 'remote_work' and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in)), 0),
    coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in))))
      filter (where interval_category = 'outdoor_duty' and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in)), 0)
  into office_sec, outside_sec, unverified_sec, remote_sec, outdoor_sec
  from public.attendance_intervals
  where attendance_id = p_attendance_id;

  -- Total break seconds
  select coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in)))), 0)
  into break_sec
  from public.break_sessions
  where attendance_id = p_attendance_id
    and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in);

  -- Intersect unpaid breaks ONLY with office_presence (never double-subtract outside_office or unverified)
  select coalesce(sum(
    extract(epoch from (
      least(least(coalesce(i.ended_at, cutoff), cutoff), least(coalesce(b.ended_at, cutoff), cutoff)) -
      greatest(greatest(i.started_at, att.check_in), greatest(b.started_at, att.check_in))
    ))
  ), 0)
  into unpaid_break_in_office
  from public.attendance_intervals i
  join public.break_sessions b on b.attendance_id = i.attendance_id
  where i.attendance_id = p_attendance_id
    and i.interval_category = 'office_presence'
    and coalesce(b.is_paid, false) = false
    and least(least(coalesce(i.ended_at, cutoff), cutoff), least(coalesce(b.ended_at, cutoff), cutoff)) >
        greatest(greatest(i.started_at, att.check_in), greatest(b.started_at, att.check_in));

  -- Intersect unpaid breaks with remote_work / outdoor_duty
  select coalesce(sum(
    extract(epoch from (
      least(least(coalesce(i.ended_at, cutoff), cutoff), least(coalesce(b.ended_at, cutoff), cutoff)) -
      greatest(greatest(i.started_at, att.check_in), greatest(b.started_at, att.check_in))
    ))
  ), 0)
  into unpaid_break_in_external
  from public.attendance_intervals i
  join public.break_sessions b on b.attendance_id = i.attendance_id
  where i.attendance_id = p_attendance_id
    and i.interval_category in ('remote_work', 'outdoor_duty')
    and coalesce(b.is_paid, false) = false
    and least(least(coalesce(i.ended_at, cutoff), cutoff), least(coalesce(b.ended_at, cutoff), cutoff)) >
        greatest(greatest(i.started_at, att.check_in), greatest(b.started_at, att.check_in));

  verified_work_sec := greatest(0, office_sec - unpaid_break_in_office);
  recognized_sec := greatest(0, verified_work_sec + greatest(0, (remote_sec + outdoor_sec) - unpaid_break_in_external));

  if recognized_sec - sched_sec >= ot_thresh_sec then
    pot_ot_min := floor((recognized_sec - sched_sec) / 60)::integer;
  end if;

  update public.attendance set
    office_presence_minutes = floor(office_sec / 60)::integer,
    verified_work_minutes = floor(verified_work_sec / 60)::integer,
    outside_office_minutes = floor(outside_sec / 60)::integer,
    break_minutes = floor(break_sec / 60)::integer,
    unverified_minutes = floor(unverified_sec / 60)::integer,
    approved_external_minutes = floor((remote_sec + outdoor_sec) / 60)::integer,
    potential_overtime_minutes = pot_ot_min,
    total_minutes = floor(recognized_sec / 60)::integer
  where id = p_attendance_id;
end;
$$;

-- 9. Attendance 3.0 Event Processor RPC (Server-Authoritative)
create or replace function public.prolx_record_attendance_v3(
  p_org uuid,
  p_event uuid,
  p_type text,
  p_break text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy double precision default null,
  p_device_session text default null,
  p_occurred_at timestamptz default null,
  p_source text default 'manual',
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  now_ts timestamptz := clock_timestamp();
  event_time timestamptz := now_ts;
  business_day date;
  entry public.attendance;
  receipt public.attendance_events;
  current_break public.break_sessions;
  open_interval public.attendance_intervals;
  pol public.attendance_policies;
  ver jsonb;
  v_loc_id uuid;
  v_loc_name text;
  v_work_mode text := 'office';
  v_dist integer;
  v_acc integer;
  v_class text;
  v_sched_min integer := 480;
  v_interval_cat text := 'office_presence';
  v_attendance_id uuid;
  v_is_late boolean := false;
  v_late_grace integer := 15;
  v_sched_start time := '09:00';
  v_effective_at timestamptz;
  v_suspicious text[] := '{}';
  v_on_leave boolean := false;
  v_is_holiday boolean := false;
begin
  perform public.prolx_require('staff', p_org);
  if p_event is null or p_type is null or p_type not in (
    'check_in', 'check_out', 'start_break', 'end_break',
    'auto_check_in', 'office_exit', 'office_reentry',
    'location_unverified', 'location_recovered'
  ) then
    raise exception 'Invalid attendance event' using errcode = '22023';
  end if;

  if not exists (select 1 from public.organizations o where o.id = p_org and o.slug = 'prolx') then
    raise exception 'Attendance workspace is unavailable' using errcode = '42501';
  end if;

  select * into pol from public.attendance_policies where organization_id = p_org;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 604));

  -- Idempotency check
  select * into receipt from public.attendance_events where id = p_event;
  if found then
    if receipt.quarantined then
      raise exception 'Stale attendance event from archived period' using errcode = '22023';
    end if;
    if (receipt.profile_id, receipt.organization_id, receipt.event_type) is distinct from (actor, p_org, p_type) then
      raise exception 'Attendance event identifier is already in use' using errcode = '22023';
    end if;
    return jsonb_build_object('attendance_id', receipt.attendance_id, 'idempotent', true);
  end if;

  -- Timestamp plausibility: offline/transition events can carry occurred_at within reasonable bounds, otherwise server clock
  if p_occurred_at is not null and p_occurred_at <= now_ts + interval '2 minutes' and p_occurred_at >= now_ts - interval '48 hours' then
    if p_source = 'offline_sync' or p_type in ('office_exit', 'office_reentry') then
      event_time := p_occurred_at;
    end if;
  end if;

  select (event_time at time zone coalesce(o.timezone, 'Asia/Karachi'))::date
  into business_day from public.organizations o where o.id = p_org;

  -- Compute employee scheduled working minutes & start time
  select
    greatest(60, floor(extract(epoch from (ws.end_time - ws.start_time)) / 60)::integer),
    ws.start_time
  into v_sched_min, v_sched_start
  from public.work_schedules ws
  where ws.organization_id = p_org and ws.is_default = true
  order by ws.created_at asc limit 1;
  v_sched_min := coalesce(v_sched_min, 480);

  -- Server-side location verification
  ver := public.prolx_verify_location_server(p_org, actor, business_day, p_lat, p_lng, p_accuracy);
  v_loc_id := nullif(ver->>'location_id', '')::uuid;
  v_loc_name := ver->>'location_name';
  v_work_mode := coalesce(ver->>'work_mode', 'office');
  v_dist := (ver->>'distance_m')::integer;
  v_acc := (ver->>'accuracy_m')::integer;
  v_class := coalesce(ver->>'classification', 'no_locations');

  -- Fetch currently open session
  select * into entry from public.attendance a
  where a.user_id = actor and a.archived_at is null and a.engine_version = 2
    and a.check_in is not null and a.check_out is null
  order by a.date desc, a.id limit 1 for update;

  if p_type in ('check_in', 'auto_check_in') then
    if entry.id is not null then
      if p_type = 'auto_check_in' then
        return jsonb_build_object('attendance_id', entry.id, 'already_open', true);
      end if;
      raise exception 'You already have an open session' using errcode = '22023';
    end if;

    -- For automatic check-in, verify no approved full-day leave or holiday and within monitoring window
    if p_type = 'auto_check_in' then
      if not coalesce(pol.auto_checkin_enabled, false) then
        raise exception 'Automatic check-in is disabled by organization policy' using errcode = '42501';
      end if;
      select exists (
        select 1 from public.leave_requests lr
        where lr.organization_id = p_org and lr.profile_id = actor and lr.status = 'approved'
          and business_day between lr.starts_on and lr.ends_on
      ) into v_on_leave;
      select exists (
        select 1 from public.holidays h
        where h.organization_id = p_org and business_day between h.starts_on and h.ends_on
      ) into v_is_holiday;
      if v_on_leave or v_is_holiday then
        return jsonb_build_object('skipped', true, 'reason', 'leave_or_holiday');
      end if;
      if v_class <> 'strong_inside' then
        raise exception 'Confirmed inside-office location is required for automatic check-in' using errcode = '22023';
      end if;
    end if;

    -- If GPS verification is strictly required by policy, reject check-in when outside
    if coalesce(pol.gps_verification_required, false) and v_work_mode = 'office' and v_class = 'strong_outside' then
      raise exception 'You appear to be outside an authorized office geofence' using errcode = '22023';
    end if;

    v_late_grace := coalesce(pol.late_grace_minutes, 15);
    if v_sched_start is not null then
      v_is_late := (event_time at time zone 'Asia/Karachi')::time > (v_sched_start + make_interval(mins => v_late_grace));
    end if;

    select * into entry from public.attendance a
    where a.user_id = actor and a.date = business_day and a.archived_at is null
    for update;

    v_interval_cat := case
      when v_work_mode = 'wfh' then 'remote_work'
      when v_work_mode = 'field' then 'outdoor_duty'
      when p_lat is null and coalesce(pol.gps_verification_required, false) then 'unverified'
      when v_class = 'strong_outside' then 'outside_office'
      else 'office_presence'
    end;

    if entry.id is null or entry.engine_version = 1 then
      if entry.id is not null and entry.engine_version = 1 then
        update public.attendance set archived_at = now_ts where id = entry.id;
      end if;
      insert into public.attendance (
        user_id, date, check_in, status, created_by, sessions, engine_version,
        tracking_status, work_mode, reset_generation, total_minutes,
        office_id, work_location_name, location_state, last_verified_at, last_heartbeat_at,
        last_distance_m, last_accuracy_m, device_session_id, scheduled_minutes, policy_version
      ) values (
        actor, business_day, event_time, case when v_is_late then 'late' else 'present' end, actor,
        jsonb_build_array(jsonb_build_object('check_in', event_time, 'check_out', null)),
        2,
        case
          when v_work_mode = 'wfh' then 'Working From Home'
          when v_work_mode = 'field' then 'Field Work'
          when v_class = 'strong_outside' then 'Outside Office'
          else 'Inside Office'
        end,
        v_work_mode, coalesce(pol.reset_generation, 1), 0,
        case when v_work_mode = 'office' then v_loc_id else null end,
        v_loc_name,
        case
          when v_work_mode = 'wfh' then 'Approved Remote Work'
          when v_work_mode = 'field' then 'Approved Outdoor Duty'
          when v_class = 'strong_inside' then 'Inside Office'
          when v_class = 'strong_outside' then 'Outside Office'
          when p_lat is null then 'Waiting for Location'
          else 'Boundary / Rechecking'
        end,
        case when p_lat is not null then event_time else null end,
        now_ts, v_dist, v_acc, p_device_session, v_sched_min, coalesce(pol.policy_version, 1)
      ) returning id into v_attendance_id;
    else
      -- Re-opening on same day (e.g. second shift or after checkout) without overwriting first check_in
      update public.attendance set
        check_out = null,
        checkout_reason = null,
        status = case when status = 'absent' then (case when v_is_late then 'late' else 'present' end) else status end,
        tracking_status = case when v_work_mode = 'wfh' then 'Working From Home' when v_work_mode = 'field' then 'Field Work' else 'Inside Office' end,
        work_mode = v_work_mode,
        office_id = coalesce(case when v_work_mode = 'office' then v_loc_id else null end, office_id),
        work_location_name = coalesce(v_loc_name, work_location_name),
        location_state = case when v_work_mode = 'wfh' then 'Approved Remote Work' when v_work_mode = 'field' then 'Approved Outdoor Duty' else 'Inside Office' end,
        last_verified_at = case when p_lat is not null then event_time else last_verified_at end,
        last_heartbeat_at = now_ts,
        last_distance_m = coalesce(v_dist, last_distance_m),
        last_accuracy_m = coalesce(v_acc, last_accuracy_m),
        device_session_id = coalesce(p_device_session, device_session_id),
        sessions = coalesce(entry.sessions, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('check_in', event_time, 'check_out', null))
      where id = entry.id returning id into v_attendance_id;
    end if;

    -- Close any stray open interval just in case, then open initial interval
    update public.attendance_intervals set ended_at = event_time,
      duration_seconds = greatest(0, floor(extract(epoch from (event_time - started_at)))::integer)
    where attendance_id = v_attendance_id and ended_at is null;

    insert into public.attendance_intervals (
      organization_id, attendance_id, profile_id, interval_category, started_at,
      verification_state, work_location_id, work_location_name, source,
      last_reliable_inside_at, evidence_confidence, policy_version
    ) values (
      p_org, v_attendance_id, actor, v_interval_cat, event_time,
      case when v_class = 'strong_inside' then 'verified' else 'uncertain' end,
      v_loc_id, v_loc_name,
      case when p_type = 'auto_check_in' then 'auto_checkin' when p_source = 'offline_sync' then 'offline_sync' else 'manual' end,
      case when v_class = 'strong_inside' then event_time else null end,
      case when v_class = 'strong_inside' then 'high' else 'medium' end,
      coalesce(pol.policy_version, 1)
    );

  else
    if entry.id is null then
      raise exception 'No open attendance session' using errcode = '22023';
    end if;
    v_attendance_id := entry.id;
    select * into current_break from public.break_sessions b where b.attendance_id = entry.id and ended_at is null for update;
    select * into open_interval from public.attendance_intervals i where i.attendance_id = entry.id and ended_at is null for update;

    case p_type
      when 'start_break' then
        if current_break.id is not null or p_break is null or p_break not in ('lunch','prayer','personal') then
          raise exception 'Choose a break type or end your existing break' using errcode = '22023';
        end if;
        insert into public.break_sessions (attendance_id, started_at, break_type, is_paid)
        values (entry.id, event_time, p_break, false);
        update public.attendance set tracking_status = 'On Break', last_heartbeat_at = now_ts where id = entry.id;

      when 'end_break' then
        if current_break.id is null then raise exception 'No open break' using errcode = '22023'; end if;
        update public.break_sessions set ended_at = event_time where id = current_break.id;
        update public.attendance set
          tracking_status = case
            when location_state = 'Outside Office' then 'Outside Office'
            when location_state = 'Location Unverified' then 'Location Unverified'
            when work_mode = 'wfh' then 'Working From Home'
            when work_mode = 'field' then 'Field Work'
            else 'Inside Office'
          end,
          last_heartbeat_at = now_ts
        where id = entry.id;

      when 'office_exit' then
        if open_interval.id is not null and open_interval.interval_category = 'outside_office' then
          return jsonb_build_object('attendance_id', entry.id, 'idempotent_state', true);
        end if;
        v_effective_at := coalesce((p_metadata->>'effective_at')::timestamptz, event_time);
        if v_effective_at < entry.check_in then v_effective_at := entry.check_in; end if;
        if open_interval.id is not null and v_effective_at < open_interval.started_at then
          v_effective_at := open_interval.started_at;
        end if;

        if open_interval.id is not null then
          update public.attendance_intervals set
            ended_at = v_effective_at,
            duration_seconds = greatest(0, floor(extract(epoch from (v_effective_at - started_at)))::integer)
          where id = open_interval.id;
        end if;

        insert into public.attendance_intervals (
          organization_id, attendance_id, profile_id, interval_category, started_at,
          verification_state, work_location_id, work_location_name, source,
          last_reliable_inside_at, first_reliable_outside_at, transition_confirmed_at, effective_transition_at,
          evidence_confidence, policy_version
        ) values (
          p_org, entry.id, actor, 'outside_office', v_effective_at,
          'verified_outside', v_loc_id, v_loc_name, 'auto_geofence',
          (p_metadata->>'last_reliable_inside_at')::timestamptz,
          (p_metadata->>'first_reliable_outside_at')::timestamptz,
          now_ts, v_effective_at,
          case when v_class = 'strong_outside' then 'high' else 'medium' end,
          coalesce(pol.policy_version, 1)
        );

        update public.attendance set
          location_state = 'Outside Office',
          tracking_status = case when current_break.id is not null then 'On Break' else 'Outside Office' end,
          latest_exit_at = v_effective_at,
          last_verified_at = now_ts,
          last_heartbeat_at = now_ts,
          last_distance_m = coalesce(v_dist, last_distance_m),
          last_accuracy_m = coalesce(v_acc, last_accuracy_m)
        where id = entry.id;

      when 'office_reentry', 'location_recovered' then
        if open_interval.id is not null and open_interval.interval_category = 'office_presence' then
          return jsonb_build_object('attendance_id', entry.id, 'idempotent_state', true);
        end if;
        v_effective_at := coalesce((p_metadata->>'effective_at')::timestamptz, event_time);
        if open_interval.id is not null and v_effective_at < open_interval.started_at then
          v_effective_at := open_interval.started_at;
        end if;

        if open_interval.id is not null then
          update public.attendance_intervals set
            ended_at = v_effective_at,
            duration_seconds = greatest(0, floor(extract(epoch from (v_effective_at - started_at)))::integer)
          where id = open_interval.id;
        end if;

        v_interval_cat := case
          when v_work_mode = 'wfh' then 'remote_work'
          when v_work_mode = 'field' then 'outdoor_duty'
          else 'office_presence'
        end;

        insert into public.attendance_intervals (
          organization_id, attendance_id, profile_id, interval_category, started_at,
          verification_state, work_location_id, work_location_name, source,
          last_reliable_inside_at, transition_confirmed_at, effective_transition_at,
          evidence_confidence, policy_version
        ) values (
          p_org, entry.id, actor, v_interval_cat, v_effective_at,
          'verified', v_loc_id, v_loc_name, 'auto_geofence',
          now_ts, now_ts, v_effective_at,
          case when v_class = 'strong_inside' then 'high' else 'medium' end,
          coalesce(pol.policy_version, 1)
        );

        update public.attendance set
          location_state = case when v_work_mode = 'wfh' then 'Approved Remote Work' when v_work_mode = 'field' then 'Approved Outdoor Duty' else 'Inside Office' end,
          tracking_status = case when current_break.id is not null then 'On Break' when v_work_mode = 'wfh' then 'Working From Home' else 'Inside Office' end,
          latest_reentry_at = case when p_type = 'office_reentry' then v_effective_at else latest_reentry_at end,
          work_location_name = coalesce(v_loc_name, work_location_name),
          last_verified_at = now_ts,
          last_heartbeat_at = now_ts,
          last_distance_m = coalesce(v_dist, last_distance_m),
          last_accuracy_m = coalesce(v_acc, last_accuracy_m)
        where id = entry.id;

      when 'location_unverified' then
        if open_interval.id is not null and open_interval.interval_category = 'unverified' then
          return jsonb_build_object('attendance_id', entry.id, 'idempotent_state', true);
        end if;
        if open_interval.id is not null then
          update public.attendance_intervals set
            ended_at = event_time,
            duration_seconds = greatest(0, floor(extract(epoch from (event_time - started_at)))::integer)
          where id = open_interval.id;
        end if;
        insert into public.attendance_intervals (
          organization_id, attendance_id, profile_id, interval_category, started_at,
          verification_state, work_location_id, work_location_name, source,
          evidence_confidence, policy_version
        ) values (
          p_org, entry.id, actor, 'unverified', event_time,
          'unverified', v_loc_id, v_loc_name, 'heartbeat_stale',
          'uncertain', coalesce(pol.policy_version, 1)
        );
        update public.attendance set
          location_state = 'Location Unverified',
          tracking_status = case when current_break.id is not null then 'On Break' else 'Location Unverified' end,
          last_heartbeat_at = now_ts
        where id = entry.id;

      when 'check_out' then
        if current_break.id is not null then
          update public.break_sessions set ended_at = event_time where id = current_break.id;
        end if;
        if open_interval.id is not null then
          update public.attendance_intervals set
            ended_at = event_time,
            duration_seconds = greatest(0, floor(extract(epoch from (event_time - started_at)))::integer)
          where id = open_interval.id;
        end if;

        update public.attendance set
          check_out = event_time,
          checkout_reason = coalesce(nullif(p_metadata->>'reason', ''), 'Employee checkout'),
          tracking_status = 'Checked Out',
          location_state = case when p_lat is not null then (case when v_class = 'strong_inside' then 'Inside Office' when v_class = 'strong_outside' then 'Outside Office' else location_state end) else 'Location Unverified' end,
          last_heartbeat_at = now_ts,
          last_distance_m = coalesce(v_dist, last_distance_m),
          last_accuracy_m = coalesce(v_acc, last_accuracy_m),
          sessions = jsonb_set(
            coalesce(entry.sessions, jsonb_build_array(jsonb_build_object('check_in', entry.check_in, 'check_out', null))),
            array[(greatest(0, jsonb_array_length(coalesce(entry.sessions, '[{"check_in":null}]'::jsonb)) - 1))::text, 'check_out'],
            to_jsonb(event_time)
          )
        where id = entry.id;
    end case;
  end if;

  perform public.prolx_recalculate_attendance_totals(v_attendance_id);

  insert into public.attendance_events (
    id, organization_id, attendance_id, profile_id, event_type, occurred_at, reset_generation,
    latitude, longitude, accuracy_m, distance_m, location_state, work_location_id, work_location_name,
    source, device_session_id, evidence_confidence, effective_at, confirmed_at, metadata
  ) values (
    p_event, p_org, v_attendance_id, actor, p_type, event_time, coalesce(pol.reset_generation, 1),
    p_lat, p_lng, p_accuracy, v_dist,
    coalesce(v_class, 'unknown'), v_loc_id, v_loc_name,
    coalesce(p_source, 'manual'), p_device_session,
    case when v_class in ('strong_inside', 'strong_outside') then 'high' when p_lat is not null then 'medium' else 'uncertain' end,
    coalesce(v_effective_at, event_time), now_ts, coalesce(p_metadata, '{}'::jsonb)
  );

  if p_device_session is not null then
    insert into public.attendance_device_sessions (
      organization_id, profile_id, device_session_id, location_state, work_location_name,
      last_distance_m, last_accuracy_m, last_verified_at, last_seen_at, is_active
    ) values (
      p_org, actor, p_device_session, coalesce((select location_state from public.attendance where id = v_attendance_id), 'Waiting for Location'),
      v_loc_name, v_dist, v_acc, case when p_lat is not null then now_ts else null end, now_ts, p_type <> 'check_out'
    )
    on conflict (organization_id, profile_id, device_session_id) do update set
      location_state = excluded.location_state,
      work_location_name = excluded.work_location_name,
      last_distance_m = excluded.last_distance_m,
      last_accuracy_m = excluded.last_accuracy_m,
      last_verified_at = coalesce(excluded.last_verified_at, attendance_device_sessions.last_verified_at),
      last_seen_at = now_ts,
      is_active = excluded.is_active;
  end if;

  return jsonb_build_object(
    'attendance_id', v_attendance_id,
    'verification', ver,
    'suspicious_flags', v_suspicious
  );
end;
$$;
revoke all on function public.prolx_record_attendance_v3(uuid, uuid, text, text, double precision, double precision, double precision, text, timestamptz, text, jsonb) from public, anon, authenticated;
grant execute on function public.prolx_record_attendance_v3(uuid, uuid, text, text, double precision, double precision, double precision, text, timestamptz, text, jsonb) to authenticated;

-- Keep legacy 4-arg prolx_record_attendance compatible by delegating to v3
create or replace function public.prolx_record_attendance(p_org uuid, p_event uuid, p_type text, p_break text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  res jsonb;
begin
  res := public.prolx_record_attendance_v3(p_org, p_event, p_type, p_break);
  return (res->>'attendance_id')::uuid;
end;
$$;

-- 10. Lightweight ~60s Heartbeat RPC (no bloated GPS trails)
create or replace function public.prolx_attendance_heartbeat(
  p_org uuid,
  p_event uuid,
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy double precision default null,
  p_candidate_state text default null,
  p_device_session text default null,
  p_observed_at timestamptz default null
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  now_ts timestamptz := clock_timestamp();
  entry public.attendance;
  ver jsonb := '{}'::jsonb;
  v_dist integer;
  v_acc integer;
  v_loc_name text;
  v_class text;
begin
  perform public.prolx_require('staff', p_org);

  select * into entry from public.attendance a
  where a.user_id = actor and a.archived_at is null and a.engine_version = 2
    and a.check_in is not null and a.check_out is null
  order by a.date desc, a.id limit 1;

  if entry.id is null then
    return jsonb_build_object('status', 'no_open_session');
  end if;

  if p_lat is not null and p_lng is not null then
    ver := public.prolx_verify_location_server(p_org, actor, entry.date, p_lat, p_lng, p_accuracy);
    v_dist := (ver->>'distance_m')::integer;
    v_acc := (ver->>'accuracy_m')::integer;
    v_loc_name := ver->>'location_name';
    v_class := ver->>'classification';
  end if;

  update public.attendance set
    last_active_time = now_ts,
    last_heartbeat_at = now_ts,
    last_verified_at = case when p_lat is not null and v_class in ('strong_inside', 'strong_outside', 'boundary_uncertain') then now_ts else last_verified_at end,
    last_distance_m = coalesce(v_dist, last_distance_m),
    last_accuracy_m = coalesce(v_acc, last_accuracy_m),
    work_location_name = coalesce(v_loc_name, work_location_name),
    device_session_id = coalesce(p_device_session, device_session_id),
    location_state = case
      when p_candidate_state in ('Exit Pending', 'Entry Pending', 'Boundary / Rechecking', 'GPS Unavailable', 'Permission Required', 'Location Unverified', 'Inside Office', 'Outside Office', 'Approved Remote Work', 'Approved Outdoor Duty')
        then p_candidate_state
      else location_state
    end
  where id = entry.id;

  perform public.prolx_recalculate_attendance_totals(entry.id);

  if p_device_session is not null then
    insert into public.attendance_device_sessions (
      organization_id, profile_id, device_session_id, location_state, work_location_name,
      last_distance_m, last_accuracy_m, last_verified_at, last_seen_at, is_active
    ) values (
      p_org, actor, p_device_session, coalesce(p_candidate_state, entry.location_state),
      v_loc_name, v_dist, v_acc, case when p_lat is not null then now_ts else null end, now_ts, true
    )
    on conflict (organization_id, profile_id, device_session_id) do update set
      location_state = excluded.location_state,
      work_location_name = coalesce(excluded.work_location_name, attendance_device_sessions.work_location_name),
      last_distance_m = coalesce(excluded.last_distance_m, attendance_device_sessions.last_distance_m),
      last_accuracy_m = coalesce(excluded.last_accuracy_m, attendance_device_sessions.last_accuracy_m),
      last_verified_at = coalesce(excluded.last_verified_at, attendance_device_sessions.last_verified_at),
      last_seen_at = now_ts,
      is_active = true;
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'attendance_id', entry.id,
    'server_time', now_ts,
    'verification', ver
  );
end;
$$;
revoke all on function public.prolx_attendance_heartbeat(uuid, uuid, double precision, double precision, double precision, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.prolx_attendance_heartbeat(uuid, uuid, double precision, double precision, double precision, text, text, timestamptz) to authenticated;

-- 11. Daily Attendance Timeline & Intervals RPC
create or replace function public.prolx_attendance_timeline(
  p_org uuid,
  p_workspace text,
  p_profile_id uuid default null,
  p_date date default null
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target_profile uuid := coalesce(p_profile_id, actor);
  target_date date := coalesce(p_date, (now() at time zone 'Asia/Karachi')::date);
  att public.attendance;
  intervals_json jsonb := '[]'::jsonb;
  breaks_json jsonb := '[]'::jsonb;
  events_json jsonb := '[]'::jsonb;
  corr_json jsonb := '[]'::jsonb;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace = 'staff' and target_profile <> actor then
    raise exception 'Cannot view another employee timeline' using errcode = '42501';
  end if;

  select * into att from public.attendance
  where user_id = target_profile and date = target_date and archived_at is null
  limit 1;

  if att.id is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id,
      'interval_category', i.interval_category,
      'started_at', i.started_at,
      'ended_at', i.ended_at,
      'duration_seconds', i.duration_seconds,
      'verification_state', i.verification_state,
      'work_location_name', i.work_location_name,
      'source', i.source,
      'evidence_confidence', i.evidence_confidence,
      'correction_status', i.correction_status,
      'correction_reason', i.correction_reason
    ) order by i.started_at asc), '[]'::jsonb)
    into intervals_json
    from public.attendance_intervals i
    where i.attendance_id = att.id;

    select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id,
      'break_type', b.break_type,
      'started_at', b.started_at,
      'ended_at', b.ended_at,
      'is_paid', b.is_paid
    ) order by b.started_at asc), '[]'::jsonb)
    into breaks_json
    from public.break_sessions b
    where b.attendance_id = att.id;

    select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id,
      'event_type', e.event_type,
      'occurred_at', e.occurred_at,
      'effective_at', coalesce(e.effective_at, e.occurred_at),
      'confirmed_at', e.confirmed_at,
      'work_location_name', e.work_location_name,
      'source', e.source,
      'location_state', e.location_state,
      'evidence_confidence', e.evidence_confidence,
      'distance_m', e.distance_m,
      'accuracy_m', e.accuracy_m
    ) order by e.occurred_at asc), '[]'::jsonb)
    into events_json
    from public.attendance_events e
    where e.attendance_id = att.id and e.event_type <> 'heartbeat';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'status', c.status,
    'reason', c.reason,
    'created_at', c.created_at
  ) order by c.created_at desc), '[]'::jsonb)
  into corr_json
  from public.attendance_corrections c
  where c.organization_id = p_org and c.profile_id = target_profile and c.business_date = target_date;

  return jsonb_build_object(
    'date', target_date,
    'attendance', case when att.id is null then null else to_jsonb(att) end,
    'intervals', intervals_json,
    'breaks', breaks_json,
    'events', events_json,
    'corrections', corr_json
  );
end;
$$;
revoke all on function public.prolx_attendance_timeline(uuid, text, uuid, date) from public, anon, authenticated;
grant execute on function public.prolx_attendance_timeline(uuid, text, uuid, date) to authenticated;

-- 12. HR & Management Live Attendance Monitoring RPC (privacy-safe: no raw home coordinates)
create or replace function public.prolx_hr_live_attendance(
  p_org uuid,
  p_workspace text,
  p_date date default null,
  p_department_id uuid default null,
  p_search text default ''
)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target_date date := coalesce(p_date, (now() at time zone 'Asia/Karachi')::date);
  q text := lower(trim(coalesce(p_search, '')));
  rows_json jsonb := '[]'::jsonb;
  stats_json jsonb;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr', 'management', 'team') then
    raise exception 'Live attendance monitoring access denied' using errcode = '42501';
  end if;

  with base as (
    select
      e.profile_id,
      coalesce(nullif(trim(p.full_name), ''), p.email, 'Employee') as full_name,
      p.avatar_url,
      d.id as department_id,
      coalesce(d.name, 'Unassigned') as department_name,
      o.name as assigned_office,
      a.id as attendance_id,
      a.check_in,
      a.check_out,
      a.status as daily_status,
      a.tracking_status,
      a.location_state,
      a.work_mode,
      coalesce(a.work_location_name, o.name) as work_location_name,
      a.latest_exit_at,
      a.latest_reentry_at,
      a.last_verified_at,
      a.last_heartbeat_at,
      coalesce(a.verified_work_minutes, a.total_minutes, 0) as verified_work_minutes,
      coalesce(a.outside_office_minutes, 0) as outside_office_minutes,
      coalesce(a.break_minutes, 0) as break_minutes,
      coalesce(a.unverified_minutes, 0) as unverified_minutes,
      coalesce(a.approved_external_minutes, 0) as approved_external_minutes,
      coalesce(a.potential_overtime_minutes, 0) as potential_overtime_minutes,
      coalesce(a.approved_overtime_minutes, 0) as approved_overtime_minutes,
      exists (
        select 1 from public.break_sessions bs where bs.attendance_id = a.id and bs.ended_at is null
      ) as on_break,
      exists (
        select 1 from public.leave_requests lr
        where lr.organization_id = p_org and lr.profile_id = e.profile_id
          and lr.status = 'approved' and target_date between lr.starts_on and lr.ends_on
      ) as on_leave,
      exists (
        select 1 from public.work_location_requests wlr
        where wlr.organization_id = p_org and wlr.profile_id = e.profile_id
          and wlr.status = 'approved' and target_date between wlr.starts_on and coalesce(wlr.ends_on, target_date)
          and wlr.location_type in ('home', 'temporary_remote')
      ) as approved_remote,
      exists (
        select 1 from public.work_location_requests wlr
        where wlr.organization_id = p_org and wlr.profile_id = e.profile_id
          and wlr.status = 'approved' and target_date between wlr.starts_on and coalesce(wlr.ends_on, target_date)
          and wlr.location_type in ('client_site', 'field_work')
      ) as approved_outdoor
    from public.employees e
    join public.profiles p on p.id = e.profile_id
    left join public.departments d on d.id = e.department_id
    left join public.offices o on o.id = e.office_id
    left join public.attendance a on a.user_id = e.profile_id and a.date = target_date and a.archived_at is null
    where e.organization_id = p_org
      and p.status = 'active'
      and e.employment_status in ('active', 'probation')
      and (p_department_id is null or e.department_id = p_department_id)
      and (
        p_workspace in ('executive', 'hr')
        or e.manager_id = actor
        or exists (
          select 1 from public.team_memberships tm
          join public.teams t on t.id = tm.team_id
          where tm.profile_id = e.profile_id and t.lead_id = actor
        )
      )
      and (q = '' or lower(coalesce(p.full_name, '') || ' ' || coalesce(p.email, '') || ' ' || coalesce(d.name, '')) like '%' || q || '%')
  ),
  classified as (
    select *,
      case
        when on_leave then 'approved_leave'
        when daily_status = 'absent' then 'absent'
        when check_in is not null and check_out is not null then 'checked_out'
        when check_in is not null and check_out is null then
          case
            when approved_remote or work_mode = 'wfh' then 'approved_remote'
            when approved_outdoor or work_mode = 'field' then 'approved_outdoor'
            when location_state = 'Outside Office' then 'outside_office'
            when location_state in ('Location Unverified', 'GPS Unavailable', 'Permission Required') then 'location_unverified'
            else 'inside_office'
          end
        else 'not_checked_in'
      end as presence_bucket
    from base
  )
  select
    jsonb_build_object(
      'active_employees', count(*),
      'checked_in', count(*) filter (where check_in is not null and check_out is null),
      'inside_office', count(*) filter (where presence_bucket = 'inside_office'),
      'outside_office', count(*) filter (where presence_bucket = 'outside_office'),
      'on_break', count(*) filter (where on_break),
      'location_unverified', count(*) filter (where presence_bucket = 'location_unverified'),
      'approved_remote', count(*) filter (where presence_bucket = 'approved_remote'),
      'approved_outdoor', count(*) filter (where presence_bucket = 'approved_outdoor'),
      'not_checked_in', count(*) filter (where presence_bucket = 'not_checked_in'),
      'checked_out', count(*) filter (where presence_bucket = 'checked_out'),
      'approved_leave', count(*) filter (where presence_bucket = 'approved_leave'),
      'absent', count(*) filter (where presence_bucket = 'absent')
    ),
    coalesce(jsonb_agg(jsonb_build_object(
      'profile_id', profile_id,
      'full_name', full_name,
      'avatar_url', avatar_url,
      'department_id', department_id,
      'department_name', department_name,
      'attendance_id', attendance_id,
      'presence_bucket', presence_bucket,
      'on_break', on_break,
      'location_state', location_state,
      'work_location_name', work_location_name,
      'check_in', check_in,
      'check_out', check_out,
      'latest_exit_at', latest_exit_at,
      'latest_reentry_at', latest_reentry_at,
      'last_verified_at', last_verified_at,
      'verified_work_minutes', verified_work_minutes,
      'outside_office_minutes', outside_office_minutes,
      'break_minutes', break_minutes,
      'unverified_minutes', unverified_minutes,
      'approved_external_minutes', approved_external_minutes,
      'potential_overtime_minutes', potential_overtime_minutes,
      'approved_overtime_minutes', approved_overtime_minutes
    ) order by
      case when check_in is not null and check_out is null then 0 else 1 end,
      full_name asc), '[]'::jsonb)
  into stats_json, rows_json
  from classified;

  return jsonb_build_object(
    'date', target_date,
    'stats', stats_json,
    'employees', rows_json
  );
end;
$$;
revoke all on function public.prolx_hr_live_attendance(uuid, text, date, uuid, text) from public, anon, authenticated;
grant execute on function public.prolx_hr_live_attendance(uuid, text, date, uuid, text) to authenticated;

-- 13. HR Interval Reconciliation & Overtime Approval RPCs
create or replace function public.prolx_hr_reconcile_interval(
  p_org uuid,
  p_workspace text,
  p_interval_id uuid,
  p_new_category text,
  p_reason text
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  inv public.attendance_intervals;
  att public.attendance;
  pol public.attendance_policies;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then
    raise exception 'HR authorization required' using errcode = '42501';
  end if;
  if p_new_category not in ('office_presence', 'outside_office', 'unverified', 'remote_work', 'outdoor_duty') then
    raise exception 'Invalid interval category' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Provide a reconciliation reason (min 5 chars)' using errcode = '22023';
  end if;

  select * into inv from public.attendance_intervals where id = p_interval_id and organization_id = p_org for update;
  if not found then raise exception 'Interval not found' using errcode = '22023'; end if;
  if inv.profile_id = actor and p_workspace <> 'executive' then
    raise exception 'Self-approval of attendance intervals is not permitted' using errcode = '42501';
  end if;

  select * into att from public.attendance where id = inv.attendance_id;
  select * into pol from public.attendance_policies where organization_id = p_org;
  if pol.locked_before_date is not null and att.date <= pol.locked_before_date then
    raise exception 'Attendance period is locked for payroll' using errcode = '42501';
  end if;

  update public.attendance_intervals set
    interval_category = p_new_category,
    verification_state = 'hr_verified',
    evidence_confidence = 'hr_verified',
    correction_status = 'approved',
    corrected_by = actor,
    correction_reason = trim(p_reason)
  where id = p_interval_id;

  perform public.prolx_recalculate_attendance_totals(inv.attendance_id);

  perform public.prolx_audit(p_org, p_workspace, 'hr_reconcile_interval', 'attendance_interval', p_interval_id::text,
    jsonb_build_object('old_category', inv.interval_category, 'new_category', p_new_category, 'reason', trim(p_reason)));
end;
$$;
revoke all on function public.prolx_hr_reconcile_interval(uuid, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.prolx_hr_reconcile_interval(uuid, text, uuid, text, text) to authenticated;

create or replace function public.prolx_hr_approve_overtime(
  p_org uuid,
  p_workspace text,
  p_attendance_id uuid,
  p_approved_minutes integer,
  p_reason text
)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  att public.attendance;
  pol public.attendance_policies;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then
    raise exception 'HR authorization required' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Provide an overtime approval reason (min 5 chars)' using errcode = '22023';
  end if;

  select * into att from public.attendance where id = p_attendance_id for update;
  if not found then raise exception 'Attendance record not found' using errcode = '22023'; end if;
  if att.user_id = actor and p_workspace <> 'executive' then
    raise exception 'Self-approval of overtime is not permitted' using errcode = '42501';
  end if;

  select * into pol from public.attendance_policies where organization_id = p_org;
  if pol.locked_before_date is not null and att.date <= pol.locked_before_date then
    raise exception 'Attendance period is locked for payroll' using errcode = '42501';
  end if;

  update public.attendance set
    approved_overtime_minutes = greatest(0, p_approved_minutes),
    corrected_by = actor,
    corrected_at = now(),
    correction_reason = trim(p_reason)
  where id = p_attendance_id;

  perform public.prolx_audit(p_org, p_workspace, 'hr_approve_overtime', 'attendance', p_attendance_id::text,
    jsonb_build_object('approved_overtime_minutes', p_approved_minutes, 'reason', trim(p_reason)));
end;
$$;
revoke all on function public.prolx_hr_approve_overtime(uuid, text, uuid, integer, text) from public, anon, authenticated;
grant execute on function public.prolx_hr_approve_overtime(uuid, text, uuid, integer, text) to authenticated;

-- 14. Update Policy RPC (3.0) with version audit trail
create or replace function public.prolx_update_attendance_policy_v3(
  p_org uuid,
  p_commencement_date date,
  p_auto_absence boolean,
  p_absence_grace integer,
  p_late_grace integer,
  p_half_day_minutes integer,
  p_gps_required boolean,
  p_auto_location_verification boolean,
  p_auto_checkin boolean,
  p_auto_exit boolean,
  p_auto_reentry boolean,
  p_auto_pause_on_exit boolean,
  p_entry_radius integer,
  p_exit_radius integer,
  p_gps_accuracy integer,
  p_entry_confirm_sec integer,
  p_exit_confirm_sec integer,
  p_heartbeat_sec integer,
  p_stale_sec integer,
  p_unverified_sec integer,
  p_monitoring_start time default '07:00',
  p_monitoring_end time default '22:00',
  p_overtime_threshold integer default 30,
  p_overtime_approval_required boolean default true,
  p_retention_days integer default 90,
  p_locked_before date default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  next_ver integer;
begin
  perform public.prolx_require('executive', p_org);
  if p_exit_radius < p_entry_radius then
    raise exception 'Exit radius must be greater than or equal to entry radius' using errcode = '22023';
  end if;

  select coalesce(policy_version, 1) + 1 into next_ver
  from public.attendance_policies where organization_id = p_org;
  next_ver := coalesce(next_ver, 1);

  insert into public.attendance_policies (
    organization_id, commencement_date, commencement_at, auto_absence_enabled,
    absence_grace_minutes, late_grace_minutes, half_day_minutes,
    gps_verification_required, auto_location_verification, auto_checkin_enabled,
    auto_exit_detection, auto_reentry_detection, auto_pause_on_exit,
    entry_radius_m, exit_radius_m, gps_accuracy_m,
    entry_confirmation_seconds, exit_confirmation_seconds, heartbeat_interval_seconds,
    stale_evidence_seconds, unverified_warning_seconds,
    monitoring_start_time, monitoring_end_time,
    overtime_threshold_minutes, overtime_approval_required, evidence_retention_days,
    locked_before_date, policy_version, updated_by, updated_at
  ) values (
    p_org, p_commencement_date, (p_commencement_date::text || 'T00:00:00+05:00')::timestamptz,
    coalesce(p_auto_absence, true), greatest(0, p_absence_grace), greatest(0, p_late_grace),
    greatest(60, p_half_day_minutes), coalesce(p_gps_required, false),
    coalesce(p_auto_location_verification, true), coalesce(p_auto_checkin, false),
    coalesce(p_auto_exit, true), coalesce(p_auto_reentry, true), coalesce(p_auto_pause_on_exit, true),
    p_entry_radius, p_exit_radius, p_gps_accuracy,
    p_entry_confirm_sec, p_exit_confirm_sec, p_heartbeat_sec,
    p_stale_sec, p_unverified_sec,
    coalesce(p_monitoring_start, '07:00'), coalesce(p_monitoring_end, '22:00'),
    greatest(0, p_overtime_threshold), coalesce(p_overtime_approval_required, true),
    greatest(7, p_retention_days), p_locked_before, next_ver, auth.uid(), now()
  )
  on conflict (organization_id) do update set
    commencement_date = excluded.commencement_date,
    commencement_at = excluded.commencement_at,
    auto_absence_enabled = excluded.auto_absence_enabled,
    absence_grace_minutes = excluded.absence_grace_minutes,
    late_grace_minutes = excluded.late_grace_minutes,
    half_day_minutes = excluded.half_day_minutes,
    gps_verification_required = excluded.gps_verification_required,
    auto_location_verification = excluded.auto_location_verification,
    auto_checkin_enabled = excluded.auto_checkin_enabled,
    auto_exit_detection = excluded.auto_exit_detection,
    auto_reentry_detection = excluded.auto_reentry_detection,
    auto_pause_on_exit = excluded.auto_pause_on_exit,
    entry_radius_m = excluded.entry_radius_m,
    exit_radius_m = excluded.exit_radius_m,
    gps_accuracy_m = excluded.gps_accuracy_m,
    entry_confirmation_seconds = excluded.entry_confirmation_seconds,
    exit_confirmation_seconds = excluded.exit_confirmation_seconds,
    heartbeat_interval_seconds = excluded.heartbeat_interval_seconds,
    stale_evidence_seconds = excluded.stale_evidence_seconds,
    unverified_warning_seconds = excluded.unverified_warning_seconds,
    monitoring_start_time = excluded.monitoring_start_time,
    monitoring_end_time = excluded.monitoring_end_time,
    overtime_threshold_minutes = excluded.overtime_threshold_minutes,
    overtime_approval_required = excluded.overtime_approval_required,
    evidence_retention_days = excluded.evidence_retention_days,
    locked_before_date = excluded.locked_before_date,
    policy_version = excluded.policy_version,
    updated_by = auth.uid(),
    updated_at = now();

  insert into public.attendance_policy_versions (organization_id, policy_version, snapshot, changed_by)
  select organization_id, policy_version, to_jsonb(ap), auth.uid()
  from public.attendance_policies ap where organization_id = p_org;

  perform public.prolx_audit(p_org, 'executive', 'update_policy_v3', 'attendance_policy', p_org::text,
    jsonb_build_object('policy_version', next_ver, 'auto_checkin', p_auto_checkin));
end;
$$;
revoke all on function public.prolx_update_attendance_policy_v3(uuid, date, boolean, integer, integer, integer, boolean, boolean, boolean, boolean, boolean, boolean, integer, integer, integer, integer, integer, integer, integer, integer, time, time, integer, boolean, integer, date) from public, anon, authenticated;
grant execute on function public.prolx_update_attendance_policy_v3(uuid, date, boolean, integer, integer, integer, boolean, boolean, boolean, boolean, boolean, boolean, integer, integer, integer, integer, integer, integer, integer, integer, time, time, integer, boolean, integer, date) to authenticated;

-- 15. Extend prolx_staff_overview to include Attendance 3.0 fields, intervals, policy, and approved work locations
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
  today_intervals jsonb := '[]'::jsonb;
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
  pol_json jsonb;
  approved_locs jsonb := '[]'::jsonb;
begin
  perform public.prolx_require('staff', p_org);
  select coalesce(ap.commencement_date, '2026-12-03'), to_jsonb(ap)
  into commence, pol_json
  from public.attendance_policies ap where ap.organization_id = p_org;

  month_start := greatest(month_start, commence);
  week_start := greatest(week_start, commence);

  select jsonb_build_object(
    'id', a.id,
    'date', a.date,
    'check_in', a.check_in,
    'check_out', a.check_out,
    'status', a.status,
    'tracking_status', a.tracking_status,
    'location_state', a.location_state,
    'work_mode', a.work_mode,
    'work_location_name', a.work_location_name,
    'last_verified_at', a.last_verified_at,
    'last_heartbeat_at', a.last_heartbeat_at,
    'last_distance_m', a.last_distance_m,
    'last_accuracy_m', a.last_accuracy_m,
    'latest_exit_at', a.latest_exit_at,
    'latest_reentry_at', a.latest_reentry_at,
    'office_presence_minutes', coalesce(a.office_presence_minutes, 0),
    'verified_work_minutes', coalesce(a.verified_work_minutes, 0),
    'outside_office_minutes', coalesce(a.outside_office_minutes, 0),
    'break_minutes', coalesce(a.break_minutes, 0),
    'unverified_minutes', coalesce(a.unverified_minutes, 0),
    'approved_external_minutes', coalesce(a.approved_external_minutes, 0),
    'scheduled_minutes', coalesce(a.scheduled_minutes, 480),
    'potential_overtime_minutes', coalesce(a.potential_overtime_minutes, 0),
    'approved_overtime_minutes', coalesce(a.approved_overtime_minutes, 0),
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

    select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id,
      'interval_category', i.interval_category,
      'started_at', i.started_at,
      'ended_at', i.ended_at,
      'duration_seconds', i.duration_seconds,
      'verification_state', i.verification_state,
      'work_location_name', i.work_location_name,
      'source', i.source,
      'evidence_confidence', i.evidence_confidence
    ) order by i.started_at asc), '[]'::jsonb)
    into today_intervals
    from public.attendance_intervals i
    where i.attendance_id = (today_att->>'id')::uuid;

    today_att := today_att || jsonb_build_object(
      'closed_break_seconds', closed_break_seconds,
      'intervals', today_intervals
    );
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', wlr.id,
    'name', wlr.name,
    'location_type', wlr.location_type,
    'latitude', wlr.latitude,
    'longitude', wlr.longitude,
    'entry_radius_m', wlr.entry_radius_m,
    'exit_radius_m', wlr.exit_radius_m,
    'active', true
  )), '[]'::jsonb)
  into approved_locs
  from public.work_location_requests wlr
  where wlr.organization_id = p_org and wlr.profile_id = actor and wlr.status = 'approved'
    and today_pkt >= wlr.starts_on and (wlr.ends_on is null or today_pkt <= wlr.ends_on);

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
    'commencementDate', commence,
    'policy', pol_json,
    'approvedWorkLocations', approved_locs
  );
end;
$$;

-- 16. System & Jobs Attendance Metrics RPC
create or replace function public.prolx_system_attendance_metrics(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  now_ts timestamptz := clock_timestamp();
  today_pkt date := (now_ts at time zone 'Asia/Karachi')::date;
  active_sessions integer := 0;
  stale_verifications integer := 0;
  unverified_sessions integer := 0;
  recent_events_1h integer := 0;
  quarantined_events integer := 0;
  open_intervals integer := 0;
begin
  perform public.prolx_require('executive', p_org);

  select
    count(*) filter (where check_in is not null and check_out is null),
    count(*) filter (where check_in is not null and check_out is null and coalesce(last_heartbeat_at, last_verified_at, check_in) <= now_ts - interval '3 minutes'),
    count(*) filter (where check_in is not null and check_out is null and location_state = 'Location Unverified')
  into active_sessions, stale_verifications, unverified_sessions
  from public.attendance
  where archived_at is null and engine_version = 2 and date >= today_pkt - 1;

  select
    count(*) filter (where received_at >= now_ts - interval '1 hour'),
    count(*) filter (where quarantined = true)
  into recent_events_1h, quarantined_events
  from public.attendance_events
  where organization_id = p_org;

  select count(*) into open_intervals
  from public.attendance_intervals
  where organization_id = p_org and ended_at is null;

  return jsonb_build_object(
    'active_sessions', active_sessions,
    'stale_verifications', stale_verifications,
    'unverified_sessions', unverified_sessions,
    'recent_events_1h', recent_events_1h,
    'quarantined_events', quarantined_events,
    'open_intervals', open_intervals
  );
end;
$$;
revoke all on function public.prolx_system_attendance_metrics(uuid) from public, anon, authenticated;
grant execute on function public.prolx_system_attendance_metrics(uuid) to authenticated;

-- 17. Upgrade attendance-sweep job to mark stale sessions as unverified intervals (never absent)
create or replace function public.prolx_run_job(p_job text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  run_id bigint;
  processed integer := 0;
  cutoff timestamptz := clock_timestamp();
  period timestamptz := date_trunc('minute', cutoff);
  org_rec record;
  stale_rec record;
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
      -- Batch reconcile open v2 sessions whose heartbeat exceeded 10 minutes into unverified interval
      for stale_rec in
        select a.id as att_id, a.user_id, e.organization_id,
          coalesce(a.last_heartbeat_at, a.last_active_time, a.check_in) as last_seen
        from public.attendance a
        join public.employees e on e.profile_id = a.user_id
        where a.archived_at is null
          and a.engine_version = 2
          and a.check_in is not null
          and a.check_out is null
          and a.work_mode = 'office'
          and coalesce(a.last_heartbeat_at, a.last_active_time, a.check_in) <= cutoff - interval '10 minutes'
          and a.location_state is distinct from 'Location Unverified'
          and a.location_state is distinct from 'Outside Office'
        limit 200
      loop
        update public.attendance_intervals set
          ended_at = cutoff,
          duration_seconds = greatest(0, floor(extract(epoch from (cutoff - started_at)))::integer)
        where attendance_id = stale_rec.att_id and ended_at is null and interval_category = 'office_presence';

        insert into public.attendance_intervals (
          organization_id, attendance_id, profile_id, interval_category, started_at,
          verification_state, source, evidence_confidence
        )
        select stale_rec.organization_id, stale_rec.att_id, stale_rec.user_id, 'unverified', cutoff,
          'unverified', 'heartbeat_stale', 'uncertain'
        where not exists (
          select 1 from public.attendance_intervals i where i.attendance_id = stale_rec.att_id and i.ended_at is null
        );

        update public.attendance set
          location_state = 'Location Unverified',
          tracking_status = 'Location Unverified'
        where id = stale_rec.att_id;

        perform public.prolx_recalculate_attendance_totals(stale_rec.att_id);
        processed := processed + 1;
      end loop;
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

-- 18. Enable Supabase Realtime on public.attendance (summaries only; RLS restricts row visibility)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendance'
  ) then
    alter publication supabase_realtime add table public.attendance;
  end if;
exception when others then
  null;
end $$;

commit;

