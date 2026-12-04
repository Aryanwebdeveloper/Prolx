-- ============================================================================
-- PROLX OS — ATTENDANCE 3.1 CRITICAL BUG FIX & PERFORMANCE OPTIMIZATION
-- - 5-minute default heartbeat (300s), 7m stale warning (420s), 10m unverified (600s)
-- - Separate GPS observation freshness from server heartbeat freshness
-- - Fix distant low-accuracy GPS classification (Outside Office — Verification Pending)
-- - Fix partial-day approved leave vs active/completed attendance conflict in HR
-- - Prevent stale heartbeats from reopening completed sessions or faking fresh GPS
-- ============================================================================

begin;

-- 1. Update attendance_policies for 5-minute heartbeat & GPS freshness separation
alter table public.attendance_policies
  add column if not exists gps_freshness_seconds integer not null default 180 check (gps_freshness_seconds between 30 and 600);

alter table public.attendance_policies
  alter column heartbeat_interval_seconds set default 300,
  alter column stale_evidence_seconds set default 420,
  alter column unverified_warning_seconds set default 600;

update public.attendance_policies
set
  heartbeat_interval_seconds = 300,
  stale_evidence_seconds = greatest(stale_evidence_seconds, 420),
  unverified_warning_seconds = greatest(unverified_warning_seconds, 600),
  gps_freshness_seconds = coalesce(gps_freshness_seconds, 180)
where heartbeat_interval_seconds = 60;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.attendance_policies'::regclass
      and conname = 'attendance_policies_stale_gt_heartbeat'
  ) then
    alter table public.attendance_policies
      add constraint attendance_policies_stale_gt_heartbeat
      check (stale_evidence_seconds > heartbeat_interval_seconds and unverified_warning_seconds >= stale_evidence_seconds);
  end if;
end $$;

-- 2. Fix server-side location classification for distant low-accuracy GPS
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
        'location_id', wfh_rec.id, 'location_name', wfh_rec.name,
        'location_type', wfh_rec.location_type, 'work_mode', 'wfh',
        'distance_m', 0, 'accuracy_m', round(acc),
        'entry_radius_m', wfh_rec.entry_radius_m, 'exit_radius_m', wfh_rec.exit_radius_m
      );
    end if;
    if wfh_rec.location_type in ('client_site', 'field_work') and (wfh_rec.latitude is null or wfh_rec.longitude is null) then
      return jsonb_build_object(
        'verified', true, 'classification', 'strong_inside',
        'location_id', wfh_rec.id, 'location_name', wfh_rec.name,
        'location_type', wfh_rec.location_type, 'work_mode', 'field',
        'distance_m', 0, 'accuracy_m', round(acc),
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
      'verified', false, 'classification', 'no_locations',
      'location_id', null, 'location_name', null, 'location_type', 'office', 'work_mode', 'office',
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

-- 3. Fix prolx_record_attendance_v3 to never credit distant/low-accuracy observations as verified office presence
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
  v_loc_name := ver->>'location_name';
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
    else 'Waiting for Location'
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
      when v_class = 'strong_inside' or v_class = 'no_locations' then 'office_presence'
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
        office_id, work_location_name, location_state, last_verified_at, last_heartbeat_at,
        last_distance_m, last_accuracy_m, device_session_id, scheduled_minutes, policy_version
      ) values (
        actor, business_day, event_time, case when v_is_late then 'late' else 'present' end, actor,
        jsonb_build_array(jsonb_build_object('check_in', event_time, 'check_out', null)),
        2, v_loc_state, v_work_mode, coalesce(pol.reset_generation, 1), 0,
        case when v_work_mode = 'office' then v_loc_id else null end,
        v_loc_name, v_loc_state,
        case when v_class = 'strong_inside' then event_time else null end,
        now_ts, v_dist, v_acc, p_device_session, v_sched_min, coalesce(pol.policy_version, 1)
      ) returning id into v_attendance_id;
    else
      update public.attendance set
        check_out = null,
        checkout_reason = null,
        status = case when status = 'absent' then (case when v_is_late then 'late' else 'present' end) else status end,
        tracking_status = v_loc_state,
        work_mode = v_work_mode,
        office_id = coalesce(case when v_work_mode = 'office' then v_loc_id else null end, office_id),
        work_location_name = coalesce(v_loc_name, work_location_name),
        location_state = v_loc_state,
        last_verified_at = case when v_class = 'strong_inside' then event_time else last_verified_at end,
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
      verification_state, work_location_id, work_location_name, source,
      last_reliable_inside_at, evidence_confidence, policy_version
    ) values (
      p_org, v_attendance_id, actor, v_interval_cat, event_time,
      case when v_class = 'strong_inside' then 'verified' else 'uncertain' end,
      v_loc_id, v_loc_name,
      case when p_type = 'auto_check_in' then 'auto_checkin' when p_source = 'offline_sync' then 'offline_sync' else 'manual' end,
      case when v_class = 'strong_inside' then event_time else null end,
      case when v_class = 'strong_inside' then 'high' when v_class = 'strong_outside' then 'high' else 'uncertain' end,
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
        if v_work_mode = 'office' and v_class <> 'strong_inside' and v_class <> 'no_locations' then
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
          location_state = case when v_class = 'distant_outside_low_accuracy' then 'Outside Office — Verification Pending' else 'Location Unverified' end,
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
          location_state = case when p_lat is not null then v_loc_state else 'Location Unverified' end,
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
      p_org, actor, p_device_session, v_loc_state,
      v_loc_name, v_dist, v_acc, case when v_class = 'strong_inside' then now_ts else null end, now_ts, p_type <> 'check_out'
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
    'verification', ver
  );
end;
$$;

-- 4. Fix prolx_attendance_heartbeat: never reopen closed sessions; keep GPS freshness separate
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
  v_loc_name text;
  v_class text;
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
    v_loc_name := ver->>'location_name';
    v_class := ver->>'classification';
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
    work_location_name = coalesce(v_loc_name, work_location_name),
    device_session_id = coalesce(p_device_session, device_session_id),
    location_state = case
      when v_class = 'distant_outside_low_accuracy' then 'Outside Office — Verification Pending'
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
      last_distance_m, last_accuracy_m, last_verified_at, last_seen_at, is_active
    ) values (
      p_org, actor, p_device_session, coalesce(p_candidate_state, entry.location_state),
      v_loc_name, v_dist, v_acc,
      case when v_gps_fresh and v_class in ('strong_inside', 'strong_outside') then p_observed_at else null end,
      now_ts, true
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
    'gps_fresh', v_gps_fresh,
    'verification', ver
  );
end;
$$;

-- 5. Fix prolx_hr_live_attendance: Partial-day leave must NOT hide active/completed attendance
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
      case
        when a.check_in is not null and a.check_out is not null
          then greatest(0, floor(extract(epoch from (a.check_out - a.check_in)) / 60)::integer)
        when a.check_in is not null
          then greatest(0, floor(extract(epoch from (clock_timestamp() - a.check_in)) / 60)::integer)
        else 0
      end as total_elapsed_minutes,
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
      (approved_leave_hours >= default_sched_hours) as full_day_leave,
      (approved_leave_hours > 0 and approved_leave_hours < default_sched_hours) as partial_day_leave,
      case
        when check_in is not null and check_out is not null then 'checked_out'
        when check_in is not null and check_out is null then
          case
            when approved_remote or work_mode = 'wfh' then 'approved_remote'
            when approved_outdoor or work_mode = 'field' then 'approved_outdoor'
            when location_state in ('Outside Office', 'Outside Office — Verification Pending') then 'outside_office'
            when location_state in ('Location Unverified', 'GPS Unavailable', 'Permission Required', 'Boundary / Rechecking') then 'location_unverified'
            else 'inside_office'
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
      'attendance_id', attendance_id,
      'presence_bucket', presence_bucket,
      'on_break', on_break,
      'full_day_leave', full_day_leave,
      'partial_day_leave', partial_day_leave,
      'approved_leave_hours', approved_leave_hours,
      'location_state', location_state,
      'work_location_name', work_location_name,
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
      'total_elapsed_minutes', total_elapsed_minutes,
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

-- 6. Extend prolx_staff_overview with today's approved leave hours & last_heartbeat_at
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
  today_leave_hours numeric := 0;
begin
  perform public.prolx_require('staff', p_org);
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
    'todayApprovedLeaveHours', today_leave_hours
  );
end;
$$;

-- 7. Update prolx_run_job('attendance-sweep') to respect 10m unverified threshold (compatible with 5m heartbeat)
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
      for stale_rec in
        select a.id as att_id, a.user_id, e.organization_id,
          coalesce(ap.unverified_warning_seconds, 600) as unverified_sec
        from public.attendance a
        join public.employees e on e.profile_id = a.user_id
        left join public.attendance_policies ap on ap.organization_id = e.organization_id
        where a.archived_at is null
          and a.engine_version = 2
          and a.check_in is not null
          and a.check_out is null
          and a.work_mode = 'office'
          and coalesce(a.last_heartbeat_at, a.last_active_time, a.check_in) <= cutoff - make_interval(secs => greatest(600, coalesce(ap.unverified_warning_seconds, 600)))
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

commit;

