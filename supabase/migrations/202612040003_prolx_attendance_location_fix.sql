-- ============================================================================
-- PROLX OS — ATTENDANCE LOCATION MAPPING & DURATION RECONCILIATION FIX
-- 1. Separate assigned_office, verified_work_location, nearest_office,
--    last_confirmed_location, and location_confidence.
-- 2. Never return or store nearest/assigned office as verified work_location_name
--    when outside office, low accuracy, or unverified.
-- 3. Prevent manual check-in without verified location from creating
--    office_presence intervals; never count uncertain intervals as verified work.
-- 4. Separate daily span_minutes, active_session_minutes, and inactive_gap_minutes.
-- 5. Auditable reconciliation of existing affected records without data loss.
-- ============================================================================

begin;

-- 1. Schema additions for clean location & duration separation
alter table public.attendance
  add column if not exists nearest_office_id uuid references public.offices(id) on delete set null,
  add column if not exists nearest_office_name text,
  add column if not exists last_confirmed_location text,
  add column if not exists location_confidence text,
  add column if not exists span_minutes integer not null default 0,
  add column if not exists active_session_minutes integer not null default 0,
  add column if not exists inactive_gap_minutes integer not null default 0;

alter table public.attendance_intervals
  add column if not exists nearest_office_name text;

alter table public.attendance_events
  add column if not exists nearest_office_name text;

alter table public.attendance_device_sessions
  add column if not exists nearest_office_name text,
  add column if not exists last_confirmed_location text;

-- 2. Canonical location display helper
create or replace function public.prolx_classify_location_display(
  p_location_state text,
  p_verified_location text,
  p_work_mode text default 'office'
)
returns text
language sql immutable set search_path = '' as $$
  select case
    when p_work_mode = 'wfh' or p_location_state = 'Approved Remote Work' then 'Work From Home'
    when p_work_mode = 'field' or p_location_state = 'Approved Outdoor Duty' then 'Official Field Work'
    when p_location_state = 'Inside Office' and nullif(trim(coalesce(p_verified_location, '')), '') is not null
      then trim(p_verified_location)
    when p_location_state = 'Outside Office' then 'Outside Office'
    when p_location_state in ('Outside Office — Verification Pending', 'Outside Office — Unverified')
      then 'Outside Office — Unverified'
    when p_location_state in ('Permission Required', 'GPS Unavailable', 'Location Unavailable')
      then 'Location Unavailable'
    else 'Location Unverified'
  end;
$$;

-- 3. Fix prolx_verify_location_server:
--    - Evaluates ALL active offices in organization (supports multiple offices).
--    - Returns assigned_office_* separately from nearest_office_* and verified_location_name.
--    - location_name / verified_location_name is NULL unless verified inside or approved remote/field.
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
  emp_office_name text;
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
  is_verified boolean := false;
  verified_name text := null;
  confidence text := 'unavailable';
begin
  select * into pol from public.attendance_policies where organization_id = p_org;

  select e.office_id, o.name
  into emp_office_id, emp_office_name
  from public.employees e
  left join public.offices o on o.id = e.office_id
  where e.organization_id = p_org and e.profile_id = p_profile
  limit 1;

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
        'verified', true, 'classification', 'strong_inside',
        'confidence', 'high',
        'location_id', wfh_rec.id, 'location_name', 'Work From Home',
        'verified_location_name', 'Work From Home',
        'nearest_office_id', emp_office_id, 'nearest_office_name', emp_office_name,
        'assigned_office_id', emp_office_id, 'assigned_office_name', emp_office_name,
        'location_type', wfh_rec.location_type, 'work_mode', 'wfh',
        'distance_m', 0, 'accuracy_m', case when p_accuracy is not null then round(acc) else null end,
        'entry_radius_m', wfh_rec.entry_radius_m, 'exit_radius_m', wfh_rec.exit_radius_m
      );
    end if;
    if wfh_rec.location_type in ('client_site', 'field_work') and (wfh_rec.latitude is null or wfh_rec.longitude is null) then
      return jsonb_build_object(
        'verified', true, 'classification', 'strong_inside',
        'confidence', 'high',
        'location_id', wfh_rec.id, 'location_name', 'Official Field Work',
        'verified_location_name', 'Official Field Work',
        'nearest_office_id', emp_office_id, 'nearest_office_name', emp_office_name,
        'assigned_office_id', emp_office_id, 'assigned_office_name', emp_office_name,
        'location_type', wfh_rec.location_type, 'work_mode', 'field',
        'distance_m', 0, 'accuracy_m', case when p_accuracy is not null then round(acc) else null end,
        'entry_radius_m', wfh_rec.entry_radius_m, 'exit_radius_m', wfh_rec.exit_radius_m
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

  if p_lat is not null and p_lng is not null then
    for off_rec in
      select id, name, latitude, longitude, entry_radius_m, exit_radius_m, gps_accuracy_m
      from public.offices
      where organization_id = p_org
        and active = true
        and latitude is not null
        and longitude is not null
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
      'verified', false, 'classification', 'no_locations',
      'confidence', 'unavailable',
      'location_id', null, 'location_name', null, 'verified_location_name', null,
      'nearest_office_id', emp_office_id, 'nearest_office_name', emp_office_name,
      'assigned_office_id', emp_office_id, 'assigned_office_name', emp_office_name,
      'location_type', 'office', 'work_mode', 'office',
      'distance_m', null, 'accuracy_m', case when p_accuracy is not null then round(acc) else null end,
      'entry_radius_m', coalesce(pol.entry_radius_m, 150), 'exit_radius_m', coalesce(pol.exit_radius_m, 200)
    );
  end if;

  if acc > best_acc then
    if best_dist - acc >= best_exit then
      classification := 'distant_outside_low_accuracy';
    else
      classification := 'low_accuracy';
    end if;
    confidence := 'uncertain';
  elsif best_dist + acc <= best_entry then
    classification := 'strong_inside';
    is_verified := true;
    confidence := 'high';
  elsif best_dist - acc >= best_exit then
    classification := 'strong_outside';
    confidence := 'high';
  else
    classification := 'boundary_uncertain';
    confidence := 'uncertain';
  end if;

  if is_verified then
    verified_name := case
      when best_type in ('home', 'temporary_remote') then 'Work From Home'
      when best_type in ('client_site', 'field_work') then 'Official Field Work'
      else best_name
    end;
  end if;

  return jsonb_build_object(
    'verified', is_verified,
    'classification', classification,
    'confidence', confidence,
    'location_id', case when is_verified then best_id else null end,
    'location_name', verified_name,
    'verified_location_name', verified_name,
    'nearest_office_id', best_id,
    'nearest_office_name', best_name,
    'assigned_office_id', emp_office_id,
    'assigned_office_name', emp_office_name,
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

-- 4. Fix prolx_recalculate_attendance_totals:
--    - Only count VERIFIED office_presence intervals toward verified_work_minutes.
--    - Uncertain office_presence intervals count toward unverified_minutes.
--    - Compute span_minutes, active_session_minutes, and inactive_gap_minutes.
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
  v_span_sec numeric := 0;
  v_active_sec numeric := 0;
  v_gap_sec numeric := 0;
begin
  select * into att from public.attendance where id = p_attendance_id for update;
  if not found or att.check_in is null then
    return;
  end if;

  cutoff := coalesce(att.check_out, clock_timestamp());
  sched_sec := greatest(60, coalesce(att.scheduled_minutes, 480)) * 60;
  v_span_sec := greatest(0, extract(epoch from (cutoff - att.check_in)));

  if jsonb_typeof(att.sessions) = 'array' and jsonb_array_length(att.sessions) > 0 then
    select coalesce(sum(
      greatest(0, extract(epoch from (
        least(coalesce(nullif(s->>'check_out', '')::timestamptz, cutoff), cutoff) -
        (s->>'check_in')::timestamptz
      )))
    ), 0)
    into v_active_sec
    from jsonb_array_elements(att.sessions) s
    where nullif(s->>'check_in', '') is not null
      and least(coalesce(nullif(s->>'check_out', '')::timestamptz, cutoff), cutoff) > (s->>'check_in')::timestamptz;
  else
    v_active_sec := v_span_sec;
  end if;

  v_gap_sec := greatest(0, v_span_sec - v_active_sec);

  select
    coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in))))
      filter (where interval_category = 'office_presence' and verification_state = 'verified' and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in)), 0),
    coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in))))
      filter (where interval_category = 'outside_office' and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in)), 0),
    coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in))))
      filter (where (interval_category = 'unverified' or (interval_category = 'office_presence' and verification_state <> 'verified')) and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in)), 0),
    coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in))))
      filter (where interval_category = 'remote_work' and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in)), 0),
    coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in))))
      filter (where interval_category = 'outdoor_duty' and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in)), 0)
  into office_sec, outside_sec, unverified_sec, remote_sec, outdoor_sec
  from public.attendance_intervals
  where attendance_id = p_attendance_id;

  select coalesce(sum(extract(epoch from (least(coalesce(ended_at, cutoff), cutoff) - greatest(started_at, att.check_in)))), 0)
  into break_sec
  from public.break_sessions
  where attendance_id = p_attendance_id
    and least(coalesce(ended_at, cutoff), cutoff) > greatest(started_at, att.check_in);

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
    and i.verification_state = 'verified'
    and coalesce(b.is_paid, false) = false
    and least(least(coalesce(i.ended_at, cutoff), cutoff), least(coalesce(b.ended_at, cutoff), cutoff)) >
        greatest(greatest(i.started_at, att.check_in), greatest(b.started_at, att.check_in));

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
    span_minutes = floor(v_span_sec / 60)::integer,
    active_session_minutes = floor(v_active_sec / 60)::integer,
    inactive_gap_minutes = floor(v_gap_sec / 60)::integer,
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

-- 5. Fix prolx_record_attendance_v3:
--    - Never map no_locations / manual without GPS / low_accuracy to office_presence.
--    - Never store nearest/assigned office as verified work_location_name.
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
  v_nearest_id uuid;
  v_nearest_name text;
  v_assigned_id uuid;
  v_conf text := 'uncertain';
  v_work_mode text := 'office';
  v_dist integer;
  v_acc integer;
  v_class text;
  v_sched_min integer := 480;
  v_interval_cat text := 'unverified';
  v_attendance_id uuid;
  v_is_late boolean := false;
  v_late_grace integer := 15;
  v_sched_start time := '09:00';
  v_effective_at timestamptz;
  v_loc_state text;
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

  if p_occurred_at is not null and p_occurred_at <= now_ts + interval '2 minutes' and p_occurred_at >= now_ts - interval '48 hours' then
    if p_source = 'offline_sync' or p_type in ('office_exit', 'office_reentry') then
      event_time := p_occurred_at;
    end if;
  end if;

  select (event_time at time zone coalesce(o.timezone, 'Asia/Karachi'))::date
  into business_day from public.organizations o where o.id = p_org;

  select
    greatest(60, floor(extract(epoch from (ws.end_time - ws.start_time)) / 60)::integer),
    ws.start_time
  into v_sched_min, v_sched_start
  from public.work_schedules ws
  where ws.organization_id = p_org and ws.is_default = true
  order by ws.created_at asc limit 1;
  v_sched_min := coalesce(v_sched_min, 480);

  ver := public.prolx_verify_location_server(p_org, actor, business_day, p_lat, p_lng, p_accuracy);
  v_loc_id := nullif(ver->>'location_id', '')::uuid;
  v_loc_name := nullif(ver->>'verified_location_name', '');
  v_nearest_id := nullif(ver->>'nearest_office_id', '')::uuid;
  v_nearest_name := nullif(ver->>'nearest_office_name', '');
  v_assigned_id := nullif(ver->>'assigned_office_id', '')::uuid;
  v_conf := coalesce(ver->>'confidence', 'uncertain');
  v_work_mode := coalesce(ver->>'work_mode', 'office');
  v_dist := (ver->>'distance_m')::integer;
  v_acc := (ver->>'accuracy_m')::integer;
  v_class := coalesce(ver->>'classification', 'no_locations');

  v_loc_state := case
    when v_work_mode = 'wfh' then 'Approved Remote Work'
    when v_work_mode = 'field' then 'Approved Outdoor Duty'
    when v_class = 'strong_inside' then 'Inside Office'
    when v_class = 'strong_outside' then 'Outside Office'
    when v_class = 'distant_outside_low_accuracy' then 'Outside Office — Verification Pending'
    when v_class = 'low_accuracy' then 'Location Unverified'
    when v_class = 'boundary_uncertain' then 'Boundary / Rechecking'
    when p_lat is null then 'Location Unverified'
    else 'Location Unverified'
  end;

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

    if p_type = 'auto_check_in' then
      if not coalesce(pol.auto_checkin_enabled, false) then
        raise exception 'Automatic check-in is disabled by organization policy' using errcode = '42501';
      end if;
      select exists (
        select 1 from public.leave_requests lr
        where lr.organization_id = p_org and lr.profile_id = actor and lr.status = 'approved'
          and business_day between lr.starts_on and lr.ends_on
          and lr.hours >= (v_sched_min / 60.0)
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

    if coalesce(pol.gps_verification_required, false) and v_work_mode = 'office' and v_class in ('strong_outside', 'distant_outside_low_accuracy') then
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
      when v_class = 'strong_inside' then 'office_presence'
      when v_class = 'strong_outside' then 'outside_office'
      else 'unverified'
    end;

    if entry.id is null or entry.engine_version = 1 then
      if entry.id is not null and entry.engine_version = 1 then
        update public.attendance set archived_at = now_ts where id = entry.id;
      end if;
      insert into public.attendance (
        user_id, date, check_in, status, created_by, sessions, engine_version,
        tracking_status, work_mode, reset_generation, total_minutes,
        office_id, work_location_name, nearest_office_id, nearest_office_name,
        last_confirmed_location, location_confidence,
        location_state, last_verified_at, last_heartbeat_at,
        last_distance_m, last_accuracy_m, device_session_id, scheduled_minutes, policy_version
      ) values (
        actor, business_day, event_time, case when v_is_late then 'late' else 'present' end, actor,
        jsonb_build_array(jsonb_build_object('check_in', event_time, 'check_out', null)),
        2, v_loc_state, v_work_mode, coalesce(pol.reset_generation, 1), 0,
        v_assigned_id,
        v_loc_name, v_nearest_id, v_nearest_name,
        v_loc_name, v_conf,
        v_loc_state,
        case when v_class = 'strong_inside' or v_work_mode in ('wfh', 'field') then event_time else null end,
        now_ts, v_dist, v_acc, p_device_session, v_sched_min, coalesce(pol.policy_version, 1)
      ) returning id into v_attendance_id;
    else
      update public.attendance set
        check_out = null,
        checkout_reason = null,
        status = case when status = 'absent' then (case when v_is_late then 'late' else 'present' end) else status end,
        tracking_status = v_loc_state,
        work_mode = v_work_mode,
        office_id = coalesce(v_assigned_id, office_id),
        work_location_name = v_loc_name,
        nearest_office_id = coalesce(v_nearest_id, nearest_office_id),
        nearest_office_name = coalesce(v_nearest_name, nearest_office_name),
        last_confirmed_location = coalesce(v_loc_name, last_confirmed_location),
        location_confidence = v_conf,
        location_state = v_loc_state,
        last_verified_at = case when v_class = 'strong_inside' or v_work_mode in ('wfh', 'field') then event_time else last_verified_at end,
        last_heartbeat_at = now_ts,
        last_distance_m = coalesce(v_dist, last_distance_m),
        last_accuracy_m = coalesce(v_acc, last_accuracy_m),
        device_session_id = coalesce(p_device_session, device_session_id),
        sessions = coalesce(entry.sessions, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('check_in', event_time, 'check_out', null))
      where id = entry.id returning id into v_attendance_id;
    end if;

    update public.attendance_intervals set ended_at = event_time,
      duration_seconds = greatest(0, floor(extract(epoch from (event_time - started_at)))::integer)
    where attendance_id = v_attendance_id and ended_at is null;

    insert into public.attendance_intervals (
      organization_id, attendance_id, profile_id, interval_category, started_at,
      verification_state, work_location_id, work_location_name, nearest_office_name, source,
      last_reliable_inside_at, evidence_confidence, policy_version
    ) values (
      p_org, v_attendance_id, actor, v_interval_cat, event_time,
      case
        when v_class = 'strong_inside' or v_work_mode in ('wfh', 'field') then 'verified'
        when v_class = 'strong_outside' then 'verified_outside'
        else 'uncertain'
      end,
      v_loc_id, v_loc_name, v_nearest_name,
      case when p_type = 'auto_check_in' then 'auto_checkin' when p_source = 'offline_sync' then 'offline_sync' else 'manual' end,
      case when v_class = 'strong_inside' then event_time else null end,
      v_conf,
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
        update public.attendance set tracking_status = location_state, last_heartbeat_at = now_ts where id = entry.id;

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
          verification_state, work_location_id, work_location_name, nearest_office_name, source,
          last_reliable_inside_at, first_reliable_outside_at, transition_confirmed_at, effective_transition_at,
          evidence_confidence, policy_version
        ) values (
          p_org, entry.id, actor, 'outside_office', v_effective_at,
          'verified_outside', null, null, v_nearest_name, 'auto_geofence',
          (p_metadata->>'last_reliable_inside_at')::timestamptz,
          (p_metadata->>'first_reliable_outside_at')::timestamptz,
          now_ts, v_effective_at,
          case when v_class = 'strong_outside' then 'high' else 'medium' end,
          coalesce(pol.policy_version, 1)
        );

        update public.attendance set
          location_state = 'Outside Office',
          tracking_status = case when current_break.id is not null then 'On Break' else 'Outside Office' end,
          work_location_name = null,
          nearest_office_id = coalesce(v_nearest_id, nearest_office_id),
          nearest_office_name = coalesce(v_nearest_name, nearest_office_name),
          location_confidence = case when v_class = 'strong_outside' then 'high' else 'medium' end,
          latest_exit_at = v_effective_at,
          last_verified_at = now_ts,
          last_heartbeat_at = now_ts,
          last_distance_m = coalesce(v_dist, last_distance_m),
          last_accuracy_m = coalesce(v_acc, last_accuracy_m)
        where id = entry.id;

      when 'office_reentry', 'location_recovered' then
        if open_interval.id is not null and open_interval.interval_category = 'office_presence' and open_interval.verification_state = 'verified' then
          return jsonb_build_object('attendance_id', entry.id, 'idempotent_state', true);
        end if;
        if v_work_mode = 'office' and v_class <> 'strong_inside' then
          return jsonb_build_object('attendance_id', entry.id, 'rejected_low_confidence', true);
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
          verification_state, work_location_id, work_location_name, nearest_office_name, source,
          last_reliable_inside_at, transition_confirmed_at, effective_transition_at,
          evidence_confidence, policy_version
        ) values (
          p_org, entry.id, actor, v_interval_cat, v_effective_at,
          'verified', v_loc_id, v_loc_name, v_nearest_name, 'auto_geofence',
          now_ts, now_ts, v_effective_at,
          case when v_class = 'strong_inside' then 'high' else 'medium' end,
          coalesce(pol.policy_version, 1)
        );

        update public.attendance set
          location_state = case when v_work_mode = 'wfh' then 'Approved Remote Work' when v_work_mode = 'field' then 'Approved Outdoor Duty' else 'Inside Office' end,
          tracking_status = case when current_break.id is not null then 'On Break' when v_work_mode = 'wfh' then 'Working From Home' else 'Inside Office' end,
          latest_reentry_at = case when p_type = 'office_reentry' then v_effective_at else latest_reentry_at end,
          work_location_name = v_loc_name,
          last_confirmed_location = coalesce(v_loc_name, last_confirmed_location),
          nearest_office_id = coalesce(v_nearest_id, nearest_office_id),
          nearest_office_name = coalesce(v_nearest_name, nearest_office_name),
          location_confidence = 'high',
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
          verification_state, work_location_id, work_location_name, nearest_office_name, source,
          evidence_confidence, policy_version
        ) values (
          p_org, entry.id, actor, 'unverified', event_time,
          'unverified', null, null, v_nearest_name, 'heartbeat_stale',
          'uncertain', coalesce(pol.policy_version, 1)
        );
        update public.attendance set
          location_state = case when v_class = 'distant_outside_low_accuracy' then 'Outside Office — Verification Pending' else 'Location Unverified' end,
          tracking_status = case when current_break.id is not null then 'On Break' else 'Location Unverified' end,
          work_location_name = null,
          nearest_office_id = coalesce(v_nearest_id, nearest_office_id),
          nearest_office_name = coalesce(v_nearest_name, nearest_office_name),
          location_confidence = 'uncertain',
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
          location_state = case when p_lat is not null then v_loc_state else 'Location Unverified' end,
          work_location_name = v_loc_name,
          last_confirmed_location = coalesce(v_loc_name, last_confirmed_location),
          nearest_office_id = coalesce(v_nearest_id, nearest_office_id),
          nearest_office_name = coalesce(v_nearest_name, nearest_office_name),
          location_confidence = v_conf,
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
    nearest_office_name, source, device_session_id, evidence_confidence, effective_at, confirmed_at, metadata
  ) values (
    p_event, p_org, v_attendance_id, actor, p_type, event_time, coalesce(pol.reset_generation, 1),
    p_lat, p_lng, p_accuracy, v_dist,
    coalesce(v_class, 'unknown'), v_loc_id, v_loc_name,
    v_nearest_name, coalesce(p_source, 'manual'), p_device_session,
    v_conf, coalesce(v_effective_at, event_time), now_ts, coalesce(p_metadata, '{}'::jsonb)
  );

  if p_device_session is not null then
    insert into public.attendance_device_sessions (
      organization_id, profile_id, device_session_id, location_state, work_location_name,
      nearest_office_name, last_confirmed_location,
      last_distance_m, last_accuracy_m, last_verified_at, last_seen_at, is_active
    ) values (
      p_org, actor, p_device_session, v_loc_state,
      v_loc_name, v_nearest_name, v_loc_name,
      v_dist, v_acc, case when v_class = 'strong_inside' or v_work_mode in ('wfh', 'field') then now_ts else null end, now_ts, p_type <> 'check_out'
    )
    on conflict (organization_id, profile_id, device_session_id) do update set
      location_state = excluded.location_state,
      work_location_name = excluded.work_location_name,
      nearest_office_name = coalesce(excluded.nearest_office_name, attendance_device_sessions.nearest_office_name),
      last_confirmed_location = coalesce(excluded.last_confirmed_location, attendance_device_sessions.last_confirmed_location),
      last_distance_m = excluded.last_distance_m,
      last_accuracy_m = excluded.last_accuracy_m,
      last_verified_at = coalesce(excluded.last_verified_at, attendance_device_sessions.last_verified_at),
      last_seen_at = now_ts,
      is_active = excluded.is_active;
  end if;

  return jsonb_build_object(
    'attendance_id', v_attendance_id,
    'verification', ver
  );
end;
$$;

-- 6. Fix prolx_attendance_heartbeat: never store unverified office as work_location_name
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
  pol public.attendance_policies;
  ver jsonb := '{}'::jsonb;
  v_dist integer;
  v_acc integer;
  v_verified_loc text;
  v_nearest_id uuid;
  v_nearest_name text;
  v_conf text;
  v_class text;
  v_work_mode text := 'office';
  v_gps_fresh boolean := false;
  v_freshness_sec integer := 180;
begin
  perform public.prolx_require('staff', p_org);

  select * into pol from public.attendance_policies where organization_id = p_org;
  v_freshness_sec := coalesce(pol.gps_freshness_seconds, 180);

  select * into entry from public.attendance a
  where a.user_id = actor and a.archived_at is null and a.engine_version = 2
    and a.check_in is not null and a.check_out is null
  order by a.date desc, a.id limit 1;

  if entry.id is null then
    return jsonb_build_object('status', 'no_open_session', 'server_time', now_ts);
  end if;

  v_gps_fresh := (p_observed_at is not null and p_observed_at >= now_ts - make_interval(secs => v_freshness_sec));

  if p_lat is not null and p_lng is not null then
    ver := public.prolx_verify_location_server(p_org, actor, entry.date, p_lat, p_lng, p_accuracy);
    v_dist := (ver->>'distance_m')::integer;
    v_acc := (ver->>'accuracy_m')::integer;
    v_verified_loc := nullif(ver->>'verified_location_name', '');
    v_nearest_id := nullif(ver->>'nearest_office_id', '')::uuid;
    v_nearest_name := nullif(ver->>'nearest_office_name', '');
    v_conf := coalesce(ver->>'confidence', 'uncertain');
    v_class := ver->>'classification';
    v_work_mode := coalesce(ver->>'work_mode', 'office');
  end if;

  update public.attendance set
    last_active_time = now_ts,
    last_heartbeat_at = now_ts,
    last_verified_at = case
      when v_gps_fresh and v_class in ('strong_inside', 'strong_outside') then p_observed_at
      else last_verified_at
    end,
    last_distance_m = coalesce(v_dist, last_distance_m),
    last_accuracy_m = coalesce(v_acc, last_accuracy_m),
    work_location_name = case
      when p_lat is not null and p_lng is not null then v_verified_loc
      else null
    end,
    last_confirmed_location = case
      when v_gps_fresh and (v_class = 'strong_inside' or v_work_mode in ('wfh', 'field')) then coalesce(v_verified_loc, last_confirmed_location)
      else last_confirmed_location
    end,
    nearest_office_id = coalesce(v_nearest_id, nearest_office_id),
    nearest_office_name = coalesce(v_nearest_name, nearest_office_name),
    location_confidence = coalesce(v_conf, location_confidence),
    device_session_id = coalesce(p_device_session, device_session_id),
    location_state = case
      when v_class = 'distant_outside_low_accuracy' then 'Outside Office — Verification Pending'
      when v_class = 'strong_inside' then 'Inside Office'
      when v_class = 'strong_outside' then 'Outside Office'
      when p_candidate_state in (
        'Exit Pending', 'Entry Pending', 'Boundary / Rechecking',
        'GPS Unavailable', 'Permission Required', 'Location Unverified',
        'Inside Office', 'Outside Office', 'Outside Office — Verification Pending',
        'Approved Remote Work', 'Approved Outdoor Duty'
      ) then p_candidate_state
      else location_state
    end
  where id = entry.id and check_out is null;

  perform public.prolx_recalculate_attendance_totals(entry.id);

  if p_device_session is not null then
    insert into public.attendance_device_sessions (
      organization_id, profile_id, device_session_id, location_state, work_location_name,
      nearest_office_name, last_confirmed_location,
      last_distance_m, last_accuracy_m, last_verified_at, last_seen_at, is_active
    ) values (
      p_org, actor, p_device_session, coalesce(p_candidate_state, entry.location_state),
      v_verified_loc, v_nearest_name, v_verified_loc,
      v_dist, v_acc,
      case when v_gps_fresh and v_class in ('strong_inside', 'strong_outside') then p_observed_at else null end,
      now_ts, true
    )
    on conflict (organization_id, profile_id, device_session_id) do update set
      location_state = excluded.location_state,
      work_location_name = excluded.work_location_name,
      nearest_office_name = coalesce(excluded.nearest_office_name, attendance_device_sessions.nearest_office_name),
      last_confirmed_location = coalesce(excluded.last_confirmed_location, attendance_device_sessions.last_confirmed_location),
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
    'gps_fresh', v_gps_fresh,
    'verification', ver
  );
end;
$$;

-- 7. Fix prolx_hr_live_attendance:
--    - Do NOT fallback work_location_name to assigned office (o.name).
--    - Expose assigned_office, verified_work_location, nearest_office_name,
--      last_confirmed_location, location_confidence, span_minutes,
--      active_session_minutes, and inactive_gap_minutes.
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
  default_sched_hours numeric := 8.0;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr', 'management', 'team') then
    raise exception 'Live attendance monitoring access denied' using errcode = '42501';
  end if;

  select greatest(1.0, extract(epoch from (ws.end_time - ws.start_time)) / 3600.0)
  into default_sched_hours
  from public.work_schedules ws
  where ws.organization_id = p_org and ws.is_default = true
  order by ws.created_at asc limit 1;
  default_sched_hours := coalesce(default_sched_hours, 8.0);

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
      a.checkout_reason,
      a.status as daily_status,
      a.tracking_status,
      a.location_state,
      a.work_mode,
      a.work_location_name as raw_verified_location,
      a.nearest_office_name,
      a.last_confirmed_location,
      a.location_confidence,
      a.last_distance_m,
      a.last_accuracy_m,
      a.latest_exit_at,
      a.latest_reentry_at,
      a.last_verified_at,
      a.last_heartbeat_at,
      coalesce(a.verified_work_minutes, 0) as verified_work_minutes,
      coalesce(a.outside_office_minutes, 0) as outside_office_minutes,
      coalesce(a.break_minutes, 0) as break_minutes,
      coalesce(a.unverified_minutes, 0) as unverified_minutes,
      coalesce(a.approved_external_minutes, 0) as approved_external_minutes,
      coalesce(a.potential_overtime_minutes, 0) as potential_overtime_minutes,
      coalesce(a.approved_overtime_minutes, 0) as approved_overtime_minutes,
      case
        when a.check_in is not null and a.check_out is not null
          then greatest(0, floor(extract(epoch from (a.check_out - a.check_in)) / 60)::integer)
        when a.check_in is not null
          then greatest(0, floor(extract(epoch from (clock_timestamp() - a.check_in)) / 60)::integer)
        else 0
      end as span_minutes,
      case
        when a.id is null then 0
        when a.check_out is not null then coalesce(a.active_session_minutes, 0)
        when jsonb_typeof(a.sessions) = 'array' and jsonb_array_length(a.sessions) > 0 then (
          select coalesce(floor(sum(
            greatest(0, extract(epoch from (
              coalesce(nullif(s->>'check_out', '')::timestamptz, clock_timestamp()) -
              (s->>'check_in')::timestamptz
            )))
          ) / 60)::integer, 0)
          from jsonb_array_elements(a.sessions) s
          where nullif(s->>'check_in', '') is not null
        )
        when a.check_in is not null
          then greatest(0, floor(extract(epoch from (clock_timestamp() - a.check_in)) / 60)::integer)
        else 0
      end as active_session_minutes,
      exists (
        select 1 from public.break_sessions bs where bs.attendance_id = a.id and bs.ended_at is null
      ) as on_break,
      coalesce((
        select sum(lr.hours) from public.leave_requests lr
        where lr.organization_id = p_org and lr.profile_id = e.profile_id
          and lr.status = 'approved' and target_date between lr.starts_on and lr.ends_on
      ), 0)::numeric as approved_leave_hours,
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
      greatest(0, span_minutes - active_session_minutes) as inactive_gap_minutes,
      (approved_leave_hours >= default_sched_hours) as full_day_leave,
      (approved_leave_hours > 0 and approved_leave_hours < default_sched_hours) as partial_day_leave,
      case
        when check_in is null then null
        when work_mode = 'wfh' or approved_remote then 'Work From Home'
        when work_mode = 'field' or approved_outdoor then 'Official Field Work'
        when location_state = 'Inside Office' and raw_verified_location is not null then raw_verified_location
        else null
      end as verified_work_location,
      case
        when check_in is null then null
        else public.prolx_classify_location_display(
          location_state,
          raw_verified_location,
          case when approved_remote then 'wfh' when approved_outdoor then 'field' else coalesce(work_mode, 'office') end
        )
      end as display_location,
      case
        when check_in is not null and check_out is not null then 'checked_out'
        when check_in is not null and check_out is null then
          case
            when approved_remote or work_mode = 'wfh' then 'approved_remote'
            when approved_outdoor or work_mode = 'field' then 'approved_outdoor'
            when location_state in ('Outside Office', 'Outside Office — Verification Pending') then 'outside_office'
            when location_state in ('Location Unverified', 'GPS Unavailable', 'Permission Required', 'Boundary / Rechecking') then 'location_unverified'
            when location_state = 'Inside Office' and raw_verified_location is not null then 'inside_office'
            else 'location_unverified'
          end
        when approved_leave_hours >= default_sched_hours then 'approved_leave'
        when daily_status = 'absent' then 'absent'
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
      'absent', count(*) filter (where presence_bucket = 'absent'),
      'partial_day_leave', count(*) filter (where partial_day_leave)
    ),
    coalesce(jsonb_agg(jsonb_build_object(
      'profile_id', profile_id,
      'full_name', full_name,
      'avatar_url', avatar_url,
      'department_id', department_id,
      'department_name', department_name,
      'assigned_office', assigned_office,
      'verified_work_location', verified_work_location,
      'nearest_office_name', nearest_office_name,
      'last_confirmed_location', last_confirmed_location,
      'location_confidence', location_confidence,
      'last_distance_m', last_distance_m,
      'last_accuracy_m', last_accuracy_m,
      'attendance_id', attendance_id,
      'presence_bucket', presence_bucket,
      'on_break', on_break,
      'full_day_leave', full_day_leave,
      'partial_day_leave', partial_day_leave,
      'approved_leave_hours', approved_leave_hours,
      'location_state', location_state,
      'work_location_name', display_location,
      'check_in', check_in,
      'check_out', check_out,
      'checkout_reason', checkout_reason,
      'latest_exit_at', latest_exit_at,
      'latest_reentry_at', latest_reentry_at,
      'last_verified_at', last_verified_at,
      'last_heartbeat_at', last_heartbeat_at,
      'verified_work_minutes', verified_work_minutes,
      'outside_office_minutes', outside_office_minutes,
      'break_minutes', break_minutes,
      'unverified_minutes', unverified_minutes,
      'approved_external_minutes', approved_external_minutes,
      'span_minutes', span_minutes,
      'active_session_minutes', active_session_minutes,
      'inactive_gap_minutes', inactive_gap_minutes,
      'total_elapsed_minutes', active_session_minutes,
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

-- 8. Extend prolx_attendance_timeline with assigned_office, nearest_office_name, and duration breakdown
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
  assigned_office_name text;
  intervals_json jsonb := '[]'::jsonb;
  breaks_json jsonb := '[]'::jsonb;
  events_json jsonb := '[]'::jsonb;
  corr_json jsonb := '[]'::jsonb;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace = 'staff' and target_profile <> actor then
    raise exception 'Cannot view another employee timeline' using errcode = '42501';
  end if;

  select o.name into assigned_office_name
  from public.employees e
  left join public.offices o on o.id = e.office_id
  where e.organization_id = p_org and e.profile_id = target_profile
  limit 1;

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
      'nearest_office_name', i.nearest_office_name,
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
      'nearest_office_name', e.nearest_office_name,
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
    'assigned_office', assigned_office_name,
    'attendance', case when att.id is null then null else to_jsonb(att) end,
    'intervals', intervals_json,
    'breaks', breaks_json,
    'events', events_json,
    'corrections', corr_json
  );
end;
$$;

-- 9. Extend prolx_staff_overview with assigned_office_name, nearest_office_name, last_confirmed_location,
--    location_confidence, span_minutes, active_session_minutes, and inactive_gap_minutes.
create or replace function public.prolx_staff_overview(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  today_pkt date := (now() at time zone 'Asia/Karachi')::date;
  commence date := '2026-12-03';
  month_start date := date_trunc('month', today_pkt)::date;
  month_end date := (date_trunc('month', today_pkt) + interval '1 month - 1 day')::date;
  week_start date := today_pkt - 6;
  assigned_office_name text;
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
  today_leave_hours numeric := 0;
begin
  perform public.prolx_require('staff', p_org);

  select o.name into assigned_office_name
  from public.employees e
  left join public.offices o on o.id = e.office_id
  where e.organization_id = p_org and e.profile_id = actor
  limit 1;

  select coalesce(ap.commencement_date, '2026-12-03'), to_jsonb(ap)
  into commence, pol_json
  from public.attendance_policies ap where ap.organization_id = p_org;

  month_start := greatest(month_start, commence);
  week_start := greatest(week_start, commence);

  select coalesce(sum(lr.hours), 0)::numeric into today_leave_hours
  from public.leave_requests lr
  where lr.organization_id = p_org and lr.profile_id = actor
    and lr.status = 'approved' and today_pkt between lr.starts_on and lr.ends_on;

  select jsonb_build_object(
    'id', a.id,
    'date', a.date,
    'check_in', a.check_in,
    'check_out', a.check_out,
    'checkout_reason', a.checkout_reason,
    'status', a.status,
    'tracking_status', a.tracking_status,
    'location_state', a.location_state,
    'work_mode', a.work_mode,
    'work_location_name', a.work_location_name,
    'assigned_office_name', assigned_office_name,
    'nearest_office_name', a.nearest_office_name,
    'last_confirmed_location', a.last_confirmed_location,
    'location_confidence', a.location_confidence,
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
    'span_minutes', coalesce(a.span_minutes, 0),
    'active_session_minutes', coalesce(a.active_session_minutes, 0),
    'inactive_gap_minutes', coalesce(a.inactive_gap_minutes, 0),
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
      'nearest_office_name', i.nearest_office_name,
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
    'id', lt.id, 'name', lt.name, 'tracks_balance', lt.tracks_balance,
    'available_hours', coalesce(lb.available_hours, 0)
  ) order by lt.name), '[]'::jsonb)
  into leave_summary
  from public.leave_types lt
  left join public.leave_balances lb on lb.organization_id = lt.organization_id and lb.leave_type_id = lt.id and lb.profile_id = actor
  where lt.organization_id = p_org and lt.tracks_balance = true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', h.id, 'title', h.title, 'starts_on', h.starts_on, 'ends_on', h.ends_on, 'holiday_type', h.holiday_type
  ) order by h.starts_on), '[]'::jsonb)
  into upcoming_holidays
  from (
    select id, title, starts_on, ends_on, holiday_type
    from public.holidays where organization_id = p_org and ends_on >= today_pkt
    order by starts_on asc limit 5
  ) h;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'title', t.title, 'status', t.status, 'due_date', t.due_date,
    'project', coalesce(nullif(trim(pr.name), ''), pr.title, 'Project')
  ) order by t.due_date nulls last, t.created_at desc), '[]'::jsonb)
  into my_tasks
  from (
    select id, title, status, due_date, project_id, created_at
    from public.tasks where assignee_id = actor and status <> 'done'
    order by due_date nulls last, created_at desc limit 8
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
    'approvedWorkLocations', approved_locs,
    'todayApprovedLeaveHours', today_leave_hours,
    'assignedOfficeName', assigned_office_name
  );
end;
$$;

-- 10. Auditable reconciliation of existing affected records (preserves all evidence)
update public.attendance_intervals
set
  interval_category = 'unverified',
  nearest_office_name = coalesce(nearest_office_name, work_location_name),
  work_location_name = null
where interval_category = 'office_presence'
  and verification_state <> 'verified'
  and coalesce(correction_status, 'none') = 'none';

update public.attendance_intervals
set
  nearest_office_name = coalesce(nearest_office_name, work_location_name),
  work_location_name = null
where interval_category in ('outside_office', 'unverified')
  and work_location_name is not null;

update public.attendance_events
set
  nearest_office_name = coalesce(nearest_office_name, work_location_name),
  work_location_name = null
where location_state in ('strong_outside', 'distant_outside_low_accuracy', 'low_accuracy', 'boundary_uncertain', 'no_locations')
  and work_location_name is not null;

update public.attendance
set
  nearest_office_name = coalesce(nearest_office_name, work_location_name),
  work_location_name = null,
  location_confidence = case
    when location_state in ('Inside Office', 'Outside Office', 'Approved Remote Work', 'Approved Outdoor Duty') then 'high'
    else 'uncertain'
  end
where archived_at is null
  and engine_version = 2
  and location_state in (
    'Outside Office', 'Outside Office — Verification Pending', 'Outside Office — Unverified',
    'Location Unverified', 'GPS Unavailable', 'Permission Required', 'Boundary / Rechecking'
  )
  and work_location_name is not null;

do $$
declare
  rec record;
begin
  for rec in
    select id from public.attendance
    where archived_at is null and engine_version = 2 and check_in is not null
  loop
    perform public.prolx_recalculate_attendance_totals(rec.id);
  end loop;
end $$;

commit;

