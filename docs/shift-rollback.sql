begin;
drop function public.prolx_record_attendance_v3(uuid,uuid,text,text,double precision,double precision,double precision,text,timestamptz,text,jsonb);
alter function public.prolx_shift_engine(uuid,uuid,text,text,double precision,double precision,double precision,text,timestamptz,text,jsonb) rename to prolx_record_attendance_v3;
grant execute on function public.prolx_record_attendance_v3(uuid,uuid,text,text,double precision,double precision,double precision,text,timestamptz,text,jsonb) to authenticated;
drop function public.prolx_shift_status(uuid);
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
create or replace function public.prolx_review_attendance_correction(p_org uuid, p_workspace text, p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare rec public.attendance_corrections;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then raise exception 'Correction review denied' using errcode = '42501'; end if;
  if p_status not in ('approved', 'rejected') then raise exception 'Invalid correction status' using errcode = '22023'; end if;
  select * into rec from public.attendance_corrections where id = p_id and organization_id = p_org for update;
  if not found or rec.status <> 'pending' then raise exception 'Correction request already reviewed' using errcode = '22023'; end if;
  if rec.profile_id = auth.uid() then raise exception 'Cannot approve your own attendance correction' using errcode = '42501'; end if;
  update public.attendance_corrections set status = p_status, reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note where id = p_id;
  if p_status = 'approved' and rec.proposed_check_in is not null then
    insert into public.attendance (user_id, date, check_in, check_out, status, created_by, engine_version, tracking_status, notes)
    values (rec.profile_id, rec.business_date, rec.proposed_check_in, rec.proposed_check_out, 'present', auth.uid(), 2, 'HR Corrected', rec.reason)
    on conflict (user_id, date) do update set
      check_in = coalesce(excluded.check_in, public.attendance.check_in),
      check_out = coalesce(excluded.check_out, public.attendance.check_out),
      tracking_status = 'HR Corrected',
      notes = excluded.notes;
  end if;
  perform public.prolx_audit(p_org, p_workspace, p_status, 'attendance_correction', p_id::text, jsonb_build_object('profile_id', rec.profile_id));
end;
$$;
commit;
