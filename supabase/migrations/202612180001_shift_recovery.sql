begin;
-- Only the existing single-organization engine is supported.
do $$ begin
 if exists(select user_id from public.attendance where archived_at is null and engine_version=2 and check_in is not null and check_out is null group by user_id having count(*)>1) then
 raise exception 'Reconcile duplicate open shifts before upgrade'; end if;
 if to_regclass('public.attendance_single_open_v2') is null then raise exception 'Missing active shift constraint'; end if;
end $$;
alter table public.attendance_policies add column if not exists fix_max_age_seconds integer not null default 30 check(fix_max_age_seconds between 5 and 180);
create table if not exists public.attendance_action_receipts(
 organization_id uuid not null, profile_id uuid not null, event_id uuid not null, fingerprint bytea not null,
 result jsonb not null, created_at timestamptz not null default now(),primary key(organization_id,profile_id,event_id));
alter table public.attendance_action_receipts enable row level security;
revoke all on public.attendance_action_receipts from public, anon, authenticated;

create function public.prolx_shift_status(p_org uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); a public.attendance; office text; tz text; session_id uuid; started timestamptz; b jsonb;
begin
 perform public.prolx_require('staff',p_org);
 select coalesce(o.timezone,'Asia/Karachi'),f.name into tz,office from public.organizations o
 join public.employees e on e.organization_id=o.id and e.profile_id=actor
 left join public.offices f on f.organization_id=o.id and f.id=e.office_id and f.active
 where o.id=p_org and o.slug='prolx';
 if not found or actor is null then raise exception 'Attendance unavailable' using errcode='42501'; end if;
 select * into a from public.attendance where user_id=actor and archived_at is null and engine_version=2 and check_in is not null and check_out is null;
 if found then
 select id,occurred_at into session_id,started from public.attendance_events
 where attendance_id=a.id and profile_id=actor and organization_id=p_org and event_type in ('check_in','auto_check_in') and not coalesce(quarantined,false)
 order by occurred_at desc,id desc limit 1;
 if session_id is null then raise exception 'Open shift requires HR reconciliation'; end if;
 select jsonb_build_object('id',id,'break_type',break_type,'started_at',started_at) into b from public.break_sessions where attendance_id=a.id and ended_at is null;
 end if;
 return jsonb_build_object('actor',actor,'office',office,'timezone',tz,'date',(now() at time zone tz)::date,'session',session_id,'attendance_id',a.id,'started',started,'shiftDate',a.date,'pause',b,'required',coalesce((select gps_verification_required from public.attendance_policies where organization_id=p_org),false));
end $$;
revoke all on function public.prolx_shift_status(uuid) from public,anon;
grant execute on function public.prolx_shift_status(uuid) to authenticated;

alter function public.prolx_record_attendance_v3(uuid,uuid,text,text,double precision,double precision,double precision,text,timestamptz,text,jsonb) rename to prolx_shift_engine;
revoke all on function public.prolx_shift_engine(uuid,uuid,text,text,double precision,double precision,double precision,text,timestamptz,text,jsonb) from public,authenticated,anon;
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

declare actor uuid:=auth.uid(); state jsonb; saved public.attendance_action_receipts; answer jsonb; fp bytea; verdict jsonb; ttl integer;
begin
 perform public.prolx_require('staff',p_org);
 perform pg_advisory_xact_lock(hashtextextended(actor::text,604));
 state:=public.prolx_shift_status(p_org);
 if (p_source='offline_sync' or p_metadata ? 'actor') and (p_metadata->>'actor') is distinct from actor::text then raise exception 'Offline action needs employee review';end if;
 fp:=sha256(convert_to(jsonb_build_array(p_type,p_break,p_lat,p_lng,p_accuracy,p_device_session,extract(epoch from p_occurred_at),p_source,p_metadata)::text,'UTF8'));
 select * into saved from public.attendance_action_receipts where organization_id=p_org and profile_id=actor and event_id=p_event;
 if found then
 if saved.fingerprint<>fp then raise exception 'Action key already used'; end if;
 return saved.result;
 end if;
 if exists(select 1 from public.attendance_events where id=p_event) then raise exception 'Refresh attendance before retrying'; end if;
 if p_source='offline_sync' and (p_occurred_at is null or p_occurred_at<now()-interval '48 hours' or p_occurred_at>now()+interval '5 seconds') then raise exception 'Expired offline action needs HR review'; end if;
 if p_type in ('check_in','auto_check_in') and state->>'session' is not null then
 answer:=state||jsonb_build_object('already_open',true);
 else
 if p_type in ('check_out','start_break','end_break') and (state->>'session' is null or (p_metadata->>'session') is distinct from (state->>'session')) then raise exception 'Shift changed. Refresh status.'; end if;
 if p_type in ('check_in','auto_check_in') then
 select fix_max_age_seconds into ttl from public.attendance_policies where organization_id=p_org;
 if p_occurred_at is null or p_occurred_at<clock_timestamp()-make_interval(secs=>coalesce(ttl,30)) or p_occurred_at>clock_timestamp()+interval '5 seconds' then raise exception 'Location expired. Retry location.'; end if;
 if p_lat not between -90 and 90 or p_lng not between -180 and 180 or p_accuracy<=0 then raise exception 'Invalid location'; end if;
 verdict:=public.prolx_verify_location_server(p_org,actor,(state->>'date')::date,p_lat,p_lng,p_accuracy);
 if (state->>'required')::boolean  and (verdict->>'classification') is distinct from 'strong_inside' then
 return jsonb_build_object('blocked',true,'classification',verdict->>'classification','distance',verdict->'distance_m','accuracy',verdict->'accuracy_m');
 end if;
 end if;
 answer:=public.prolx_shift_engine(p_org,p_event,p_type,p_break,p_lat,p_lng,p_accuracy,p_device_session,p_occurred_at,case when p_type in ('check_in','check_out','start_break','end_break') then 'manual' else p_source end,p_metadata);
 if p_type in ('check_in','auto_check_in') then answer:=answer||jsonb_build_object('distance',verdict->'distance_m','accuracy',verdict->'accuracy_m');end if;
 end if;
 insert into public.attendance_action_receipts(organization_id,profile_id,event_id,fingerprint,result) values(p_org,actor,p_event,fp,answer);
 return answer;
end $$;
revoke all on function public.prolx_record_attendance_v3(uuid,uuid,text,text,double precision,double precision,double precision,text,timestamptz,text,jsonb) from public,anon;
grant execute on function public.prolx_record_attendance_v3(uuid,uuid,text,text,double precision,double precision,double precision,text,timestamptz,text,jsonb) to authenticated;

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
  if p_profile is distinct from auth.uid() or auth.uid() is null then raise exception 'Forbidden' using errcode='42501';end if;
  perform public.prolx_require('staff',p_org);
  select * into pol from public.attendance_policies where organization_id = p_org;

  select e.office_id, o.name
  into emp_office_id, emp_office_name
  from public.employees e
  left join public.offices o on o.id = e.office_id and o.organization_id=p_org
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

  if p_lat between -90 and 90 and p_lng between -180 and 180 then
    for off_rec in
      select id, name, latitude, longitude, entry_radius_m, exit_radius_m, gps_accuracy_m
      from public.offices
      where organization_id = p_org
        and id=emp_office_id and active = true and coalesce(entry_radius_m, pol.entry_radius_m)>0
        and latitude between -90 and 90 and longitude between -180 and 180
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

  if acc > best_acc or acc<=0 or p_accuracy is null then
    classification := 'low_accuracy'; confidence := 'uncertain';
  elsif best_dist + acc <= best_entry then
    classification := 'strong_inside';
    is_verified := true;
    confidence := 'high';
  elsif best_dist - acc > best_entry then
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
  left join public.offices o on o.id = e.office_id and o.organization_id=p_org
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
  where a.user_id=actor and a.archived_at is null and (a.date=today_pkt or (a.engine_version=2 and a.check_in is not null and a.check_out is null))
 order by (a.engine_version=2 and a.check_in is not null and a.check_out is null) desc,a.date desc limit 1;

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
declare rec public.attendance_corrections; prior_row public.attendance; after_row public.attendance;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('executive', 'hr') then raise exception 'Correction review denied' using errcode = '42501'; end if;
  if p_status not in ('approved', 'rejected') then raise exception 'Invalid correction status' using errcode = '22023'; end if;
  select * into rec from public.attendance_corrections where id = p_id and organization_id = p_org for update;
  if not found or rec.status <> 'pending' then raise exception 'Correction request already reviewed' using errcode = '22023'; end if;
  if rec.profile_id = auth.uid() then raise exception 'Cannot approve your own attendance correction' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(rec.profile_id::text,604));
  if not exists(select 1 from public.employees e join public.organizations o on o.id=e.organization_id where e.profile_id=rec.profile_id and e.organization_id=p_org and o.slug='prolx') then raise exception 'Employee unavailable';end if;
  select * into prior_row from public.attendance where user_id=rec.profile_id and date=rec.business_date for update;
  if prior_row.archived_at is not null then raise exception 'Archived attendance requires reconciliation';end if;
  if p_status='approved' and (rec.proposed_check_out<rec.proposed_check_in or rec.proposed_check_out>clock_timestamp() or rec.proposed_check_in>clock_timestamp()) then raise exception 'Invalid correction times';end if;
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
  select * into after_row from public.attendance where user_id=rec.profile_id and date=rec.business_date;
  perform public.prolx_audit(p_org,p_workspace,p_status,'attendance_correction',p_id::text,jsonb_build_object(
  'profile_id',rec.profile_id,'actor',auth.uid(),'reason',rec.reason,'note',p_note,
  'before',jsonb_build_object('id',prior_row.id,'check_in',prior_row.check_in,'check_out',prior_row.check_out,'status',prior_row.status),
  'after',jsonb_build_object('id',after_row.id,'check_in',after_row.check_in,'check_out',after_row.check_out,'status',after_row.status)));
end;
$$;
commit;
