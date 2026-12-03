-- Migration 0024: Leave Management 2.0 Runtime Fix (42703 pol_row.created_at, schedule/approval/security/attendance reconciliation)
begin;

-- 1. Sync materialized leave_balances cache from immutable ledger
create or replace function public.prolx_sync_leave_balance_cache(
  p_org uuid,
  p_profile uuid,
  p_type uuid,
  p_year integer
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  avail_mins integer := 0;
  avail_hrs numeric;
begin
  select coalesce(sum(minutes), 0)::integer into avail_mins
  from public.leave_balance_transactions
  where organization_id = p_org
    and profile_id = p_profile
    and leave_type_id = p_type
    and leave_year = p_year;

  avail_hrs := greatest(0, round(avail_mins / 60.0, 2));

  update public.leave_balances
  set available_hours = avail_hrs,
      year = p_year,
      profile_id = coalesce(profile_id, p_profile),
      user_id = coalesce(user_id, p_profile),
      updated_at = now()
  where organization_id = p_org
    and leave_type_id = p_type
    and (profile_id = p_profile or user_id = p_profile)
    and (year = p_year or year is null);

  if not found then
    insert into public.leave_balances (organization_id, profile_id, user_id, leave_type_id, year, available_hours, updated_at)
    values (p_org, p_profile, p_profile, p_type, p_year, avail_hrs, now());
  end if;

  return avail_mins;
end;
$$;

-- 2. Schedule-aware & Authorized Leave Duration Calculator
create or replace function public.prolx_calculate_leave_duration(
  p_org uuid,
  p_profile uuid,
  p_from date,
  p_to date,
  p_mode text default 'full_day',
  p_half_period text default 'morning',
  p_start_time time default null,
  p_end_time time default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  emp public.employees;
  ws public.work_schedules;
  ews public.employee_work_schedules;
  working_days integer[];
  daily_mins integer;
  unpaid_break integer := 0;
  sched_name text := 'Schedule Required';
  sched_ok boolean := false;
  d date;
  iso_dow integer;
  cal_days integer := 0;
  work_days numeric := 0;
  off_days integer := 0;
  holiday_days integer := 0;
  half_holiday_days integer := 0;
  total_mins integer := 0;
  day_mins integer := 0;
  raw_mins integer := 0;
  is_hol boolean := false;
  hol_half boolean := false;
  breakdown jsonb := '[]'::jsonb;
begin
  if actor is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if actor <> p_profile
     and not public.prolx_can('hr', p_org)
     and not public.prolx_can('executive', p_org)
     and not public.prolx_can('management', p_org)
     and not exists (
       select 1 from public.employees e2
       where e2.organization_id = p_org and e2.profile_id = p_profile and e2.manager_id = actor
     )
     and not exists (
       select 1 from public.employees e3
       join public.departments dep on dep.id = e3.department_id
       where e3.organization_id = p_org and e3.profile_id = p_profile
         and (dep.head_id = actor or dep.corporate_manager_id = actor)
     ) then
    raise exception 'Duration calculation access denied' using errcode = '42501';
  end if;

  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'Invalid leave date range' using errcode = '22023';
  end if;

  select * into emp from public.employees where organization_id = p_org and profile_id = p_profile;
  select * into ews from public.employee_work_schedules where organization_id = p_org and profile_id = p_profile;

  if ews.work_schedule_id is not null then
    select * into ws from public.work_schedules where id = ews.work_schedule_id and organization_id = p_org;
  end if;
  if ws.id is null and emp.work_schedule_id is not null then
    select * into ws from public.work_schedules where id = emp.work_schedule_id and organization_id = p_org;
  end if;
  if ws.id is null then
    select * into ws from public.work_schedules where organization_id = p_org and is_default = true limit 1;
  end if;

  if ws.id is not null then
    working_days := coalesce(ews.custom_working_days, ws.working_days);
    daily_mins := coalesce(ews.custom_daily_minutes, ws.daily_minutes);
    unpaid_break := coalesce(ws.unpaid_break_minutes, 0);
    sched_name := ws.name;
    sched_ok := (working_days is not null and array_length(working_days, 1) > 0 and daily_mins > 0);
  elsif ews.custom_working_days is not null and coalesce(ews.custom_daily_minutes, 0) > 0 then
    working_days := ews.custom_working_days;
    daily_mins := ews.custom_daily_minutes;
    sched_name := 'Custom Employee Schedule';
    sched_ok := true;
  end if;

  if not sched_ok then
    return jsonb_build_object(
      'schedule_configured', false,
      'schedule_name', 'Schedule Required',
      'calendar_days', (p_to - p_from + 1),
      'working_days', 0,
      'excluded_weekend_days', 0,
      'excluded_holiday_days', 0,
      'half_holiday_days', 0,
      'requested_minutes', 0,
      'requested_hours', 0,
      'daily_minutes', 0,
      'breakdown', '[]'::jsonb
    );
  end if;

  if p_mode = 'hourly' then
    if p_from <> p_to then
      raise exception 'Hourly leave must be within a single date' using errcode = '22023';
    end if;
    if p_start_time is null or p_end_time is null or p_end_time <= p_start_time then
      raise exception 'Select valid start and end times for hourly leave' using errcode = '22023';
    end if;
    iso_dow := extract(isodow from p_from)::integer;
    select
      exists (
        select 1 from public.holidays h
        where h.organization_id = p_org and p_from between h.starts_on and h.ends_on and not h.is_half_day
          and (h.office_id is null or h.office_id = emp.office_id)
          and (h.department_id is null or h.department_id = emp.department_id)
      ),
      exists (
        select 1 from public.holidays h
        where h.organization_id = p_org and p_from between h.starts_on and h.ends_on and h.is_half_day
          and (h.office_id is null or h.office_id = emp.office_id)
          and (h.department_id is null or h.department_id = emp.department_id)
      )
    into is_hol, hol_half;

    if not (iso_dow = any(working_days)) or is_hol then
      total_mins := 0;
    else
      raw_mins := floor(extract(epoch from (p_end_time - p_start_time)) / 60)::integer;
      -- Deduct unpaid break proportionally if interval spans > 5 hours and break is configured
      if unpaid_break > 0 and raw_mins >= 300 then
        raw_mins := greatest(15, raw_mins - unpaid_break);
      end if;
      day_mins := case when hol_half then round(daily_mins / 2.0)::integer else daily_mins end;
      total_mins := least(day_mins, greatest(15, raw_mins));
      work_days := round(total_mins::numeric / daily_mins, 2);
    end if;
    return jsonb_build_object(
      'schedule_configured', true,
      'calendar_days', 1,
      'working_days', work_days,
      'excluded_weekend_days', case when not (iso_dow = any(working_days)) then 1 else 0 end,
      'excluded_holiday_days', case when is_hol then 1 else 0 end,
      'half_holiday_days', case when hol_half then 1 else 0 end,
      'requested_minutes', total_mins,
      'requested_hours', round(total_mins / 60.0, 2),
      'daily_minutes', daily_mins,
      'schedule_name', sched_name
    );
  end if;

  if p_mode = 'half_day' and p_from <> p_to then
    raise exception 'Half-day leave applies to a single date' using errcode = '22023';
  end if;

  d := p_from;
  while d <= p_to loop
    cal_days := cal_days + 1;
    iso_dow := extract(isodow from d)::integer;

    if not (iso_dow = any(working_days)) then
      off_days := off_days + 1;
      breakdown := breakdown || jsonb_build_object('date', d, 'kind', 'weekly_off', 'minutes', 0);
    else
      select
        exists (
          select 1 from public.holidays h
          where h.organization_id = p_org and d between h.starts_on and h.ends_on and not h.is_half_day
            and (h.office_id is null or h.office_id = emp.office_id)
            and (h.department_id is null or h.department_id = emp.department_id)
        ),
        exists (
          select 1 from public.holidays h
          where h.organization_id = p_org and d between h.starts_on and h.ends_on and h.is_half_day
            and (h.office_id is null or h.office_id = emp.office_id)
            and (h.department_id is null or h.department_id = emp.department_id)
        )
      into is_hol, hol_half;

      if is_hol then
        holiday_days := holiday_days + 1;
        breakdown := breakdown || jsonb_build_object('date', d, 'kind', 'holiday', 'minutes', 0);
      elsif p_mode = 'half_day' or hol_half then
        day_mins := round(daily_mins / 2.0)::integer;
        total_mins := total_mins + day_mins;
        work_days := work_days + 0.5;
        if hol_half then half_holiday_days := half_holiday_days + 1; end if;
        breakdown := breakdown || jsonb_build_object('date', d, 'kind', case when hol_half then 'half_holiday' else 'half_day' end, 'minutes', day_mins);
      else
        total_mins := total_mins + daily_mins;
        work_days := work_days + 1;
        breakdown := breakdown || jsonb_build_object('date', d, 'kind', 'working_day', 'minutes', daily_mins);
      end if;
    end if;

    d := d + 1;
  end loop;

  return jsonb_build_object(
    'schedule_configured', true,
    'calendar_days', cal_days,
    'working_days', work_days,
    'excluded_weekend_days', off_days,
    'excluded_holiday_days', holiday_days,
    'half_holiday_days', half_holiday_days,
    'requested_minutes', total_mins,
    'requested_hours', round(total_mins / 60.0, 2),
    'daily_minutes', daily_mins,
    'schedule_name', sched_name,
    'breakdown', breakdown
  );
end;
$$;

-- 3. Repair prolx_leave_dashboard_data (fixes pol_row.created_at 42703 + adds manager scoping)
create or replace function public.prolx_leave_dashboard_data(
  p_org uuid,
  p_workspace text,
  p_year integer default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  yr integer := coalesce(p_year, extract(year from current_date)::integer);
  is_hr boolean := p_workspace in ('hr', 'executive');
  is_mgr boolean := p_workspace in ('management', 'team');
  emp public.employees;
  has_policy boolean := false;
  schedule_configured boolean := false;
  active_policy jsonb;
  balances_json jsonb;
  types_json jsonb;
  requests_json jsonb;
  holidays_json jsonb;
  policies_json jsonb := '[]'::jsonb;
  hr_stats jsonb := '{}'::jsonb;
  team_balances jsonb := '[]'::jsonb;
  dept_breakdown jsonb := '[]'::jsonb;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('staff', 'hr', 'executive', 'management', 'team') then
    raise exception 'Leave access denied' using errcode = '42501';
  end if;

  select * into emp from public.employees where organization_id = p_org and profile_id = actor;

  select exists (
    select 1 from public.employee_work_schedules ews
    where ews.organization_id = p_org and ews.profile_id = actor
  ) or emp.work_schedule_id is not null or exists (
    select 1 from public.work_schedules ws
    where ws.organization_id = p_org and ws.is_default = true
  ) into schedule_configured;

  select exists (
    select 1 from public.employee_leave_policies elp
    where elp.organization_id = p_org and elp.profile_id = actor
      and elp.effective_from <= current_date and (elp.effective_to is null or elp.effective_to >= current_date)
  ) or exists (
    select 1 from public.leave_balance_transactions tx
    where tx.organization_id = p_org and tx.profile_id = actor and tx.leave_year = yr
  ) into has_policy;

  select jsonb_build_object(
    'id', lp.id,
    'name', lp.name,
    'description', lp.description,
    'proration_enabled', lp.proration_enabled,
    'effective_from', elp.effective_from,
    'version_number', lpv.version_number
  ) into active_policy
  from public.employee_leave_policies elp
  join public.leave_policies lp on lp.id = elp.policy_id
  left join public.leave_policy_versions lpv on lpv.id = elp.policy_version_id
  where elp.organization_id = p_org and elp.profile_id = actor
    and elp.effective_from <= current_date and (elp.effective_to is null or elp.effective_to >= current_date)
  order by elp.effective_from desc limit 1;

  select coalesce(jsonb_agg(row_to_json(t_row) order by t_row.name), '[]'::jsonb)
  into types_json
  from (
    select
      lt.id, lt.name, lt.code, lt.description, lt.color, lt.icon, lt.is_paid,
      lt.tracks_balance, lt.annual_entitlement_minutes, lt.accrual_method,
      lt.min_employment_days, lt.requires_document, lt.document_after_days,
      lt.advance_notice_days, lt.max_continuous_days, lt.allow_half_day,
      lt.allow_hourly, lt.carry_forward_enabled, lt.max_carry_forward_minutes,
      lt.expiry_months, lt.allow_negative_balance, lt.approval_workflow,
      lt.is_active, lt.archived_at
    from public.leave_types lt
    where lt.organization_id = p_org and lt.archived_at is null
  ) t_row;

  select coalesce(jsonb_agg(row_to_json(b_row) order by b_row.name), '[]'::jsonb)
  into balances_json
  from (
    select
      lt.id as leave_type_id,
      lt.name,
      lt.code,
      lt.color,
      lt.icon,
      lt.is_paid,
      lt.tracks_balance,
      lt.allow_half_day,
      lt.allow_hourly,
      lt.requires_document,
      coalesce(sum(case when tx.transaction_type in ('initial_allocation','annual_allocation') then tx.minutes else 0 end), 0)::integer as allocated_minutes,
      coalesce(sum(case when tx.transaction_type = 'accrual' then tx.minutes else 0 end), 0)::integer as accrued_minutes,
      coalesce(sum(case when tx.transaction_type = 'carry_forward' then tx.minutes else 0 end), 0)::integer as carried_forward_minutes,
      coalesce(sum(case when tx.transaction_type in ('manual_credit','compensatory_credit','authorized_correction') and tx.minutes > 0 then tx.minutes else 0 end), 0)::integer as additional_credits_minutes,
      coalesce(abs(sum(case when tx.transaction_type = 'approved_consumption' then tx.minutes else 0 end)), 0)::integer as consumed_minutes,
      coalesce(abs(sum(case when tx.transaction_type in ('pending_reservation','reservation_release') then tx.minutes else 0 end)), 0)::integer as pending_reserved_minutes,
      coalesce(abs(sum(case when tx.transaction_type = 'expiry' then tx.minutes else 0 end)), 0)::integer as expired_minutes,
      coalesce(sum(tx.minutes), 0)::integer as available_minutes,
      count(tx.id)::integer as ledger_entries_count
    from public.leave_types lt
    left join public.leave_balance_transactions tx
      on tx.organization_id = lt.organization_id
      and tx.leave_type_id = lt.id
      and tx.profile_id = actor
      and tx.leave_year = yr
    where lt.organization_id = p_org and lt.archived_at is null and lt.is_active = true
    group by lt.id, lt.name, lt.code, lt.color, lt.icon, lt.is_paid, lt.tracks_balance, lt.allow_half_day, lt.allow_hourly, lt.requires_document
  ) b_row;

  select coalesce(jsonb_agg(row_to_json(r_row)), '[]'::jsonb)
  into requests_json
  from (
    select
      lr.id,
      lr.profile_id,
      p.full_name as employee_name,
      e.designation,
      d.name as department_name,
      lr.leave_type_id,
      lt.name as leave_type_name,
      lt.color as leave_type_color,
      lt.is_paid,
      lr.starts_on,
      lr.ends_on,
      lr.hours,
      coalesce(lr.requested_minutes, round(lr.hours * 60)::integer) as requested_minutes,
      lr.duration_mode,
      lr.half_day_period,
      lr.start_time,
      lr.end_time,
      lr.working_days_count,
      lr.excluded_days_count,
      lr.status,
      lr.approval_stage,
      case
        when is_hr or lr.profile_id = actor or not lr.is_medical_confidential then lr.reason
        else 'Confidential medical leave'
      end as reason,
      case
        when is_hr or lr.profile_id = actor or not lr.is_medical_confidential then lr.attachment_url
        else null
      end as attachment_url,
      lr.handover_notes,
      lr.clarification_note,
      lr.is_hr_manual,
      lr.is_retrospective,
      lr.created_at,
      lr.reviewed_at,
      (lr.profile_id = actor) as is_own
    from public.leave_requests lr
    join public.leave_types lt on lt.id = lr.leave_type_id
    join public.profiles p on p.id = lr.profile_id
    left join public.employees e on e.profile_id = lr.profile_id and e.organization_id = lr.organization_id
    left join public.departments d on d.id = e.department_id
    where lr.organization_id = p_org
      and (
        is_hr
        or lr.profile_id = actor
        or (is_mgr and (e.manager_id = actor or d.head_id = actor or d.corporate_manager_id = actor))
      )
    order by lr.created_at desc
    limit 100
  ) r_row;

  select coalesce(jsonb_agg(row_to_json(h_row) order by h_row.starts_on), '[]'::jsonb)
  into holidays_json
  from (
    select h.id, h.title, h.holiday_type, h.starts_on, h.ends_on, h.is_half_day, h.is_paid
    from public.holidays h
    where h.organization_id = p_org and h.ends_on >= current_date - 30
    order by h.starts_on asc
    limit 30
  ) h_row;

  if is_hr then
    -- FIXED: project lp.created_at so order by pol_row.created_at works!
    select coalesce(jsonb_agg(row_to_json(pol_row) order by pol_row.created_at desc), '[]'::jsonb)
    into policies_json
    from (
      select lp.id, lp.name, lp.description, lp.applicable_employment_types, lp.leave_year_start_month,
        lp.proration_enabled, lp.effective_date, lp.is_active, lp.created_at,
        (select count(*)::int from public.employee_leave_policies elp where elp.policy_id = lp.id and (elp.effective_to is null or elp.effective_to >= current_date)) as assigned_count
      from public.leave_policies lp
      where lp.organization_id = p_org and lp.archived_at is null
    ) pol_row;

    select jsonb_build_object(
      'on_leave_today', (
        select count(distinct lr.profile_id)::int from public.leave_requests lr
        where lr.organization_id = p_org and lr.status = 'approved' and current_date between lr.starts_on and lr.ends_on
      ),
      'pending_requests', (
        select count(*)::int from public.leave_requests lr
        where lr.organization_id = p_org and lr.status in ('pending', 'manager_approved', 'cancellation_requested')
      ),
      'upcoming_leave', (
        select count(*)::int from public.leave_requests lr
        where lr.organization_id = p_org and lr.status = 'approved' and lr.starts_on > current_date and lr.starts_on <= current_date + 30
      ),
      'approved_this_month', (
        select count(*)::int from public.leave_requests lr
        where lr.organization_id = p_org and lr.status = 'approved'
          and date_trunc('month', lr.starts_on) = date_trunc('month', current_date)
      ),
      'missing_policy_count', (
        select count(*)::int from public.employees e
        join public.profiles p on p.id = e.profile_id
        where e.organization_id = p_org and p.status = 'active' and e.employment_status in ('active', 'probation')
          and not exists (
            select 1 from public.employee_leave_policies elp
            where elp.organization_id = e.organization_id and elp.profile_id = e.profile_id
              and (elp.effective_to is null or elp.effective_to >= current_date)
          )
      )
    ) into hr_stats;

    select coalesce(jsonb_agg(row_to_json(tb)), '[]'::jsonb)
    into team_balances
    from (
      select
        e.profile_id,
        p.full_name,
        p.email,
        p.avatar_url,
        e.designation,
        e.employment_type,
        d.name as department_name,
        coalesce(sum(case when tx.leave_year = yr then tx.minutes else 0 end), 0)::integer as total_available_minutes,
        coalesce(abs(sum(case when tx.leave_year = yr and tx.transaction_type = 'approved_consumption' then tx.minutes else 0 end)), 0)::integer as total_used_minutes,
        exists (
          select 1 from public.employee_leave_policies elp
          where elp.organization_id = p_org and elp.profile_id = e.profile_id
            and (elp.effective_to is null or elp.effective_to >= current_date)
        ) as has_policy
      from public.employees e
      join public.profiles p on p.id = e.profile_id
      left join public.departments d on d.id = e.department_id
      left join public.leave_balance_transactions tx on tx.organization_id = e.organization_id and tx.profile_id = e.profile_id
      where e.organization_id = p_org and p.status = 'active' and e.employment_status in ('active', 'probation', 'on_leave')
      group by e.profile_id, p.full_name, p.email, p.avatar_url, e.designation, e.employment_type, d.name
      order by p.full_name nulls last
    ) tb;

    select coalesce(jsonb_agg(row_to_json(db)), '[]'::jsonb)
    into dept_breakdown
    from (
      select
        coalesce(d.name, 'Unassigned') as department,
        count(lr.id)::int as requests_count,
        coalesce(round(sum(coalesce(lr.requested_minutes, round(lr.hours * 60))) / 60.0, 1), 0) as hours_used
      from public.leave_requests lr
      left join public.employees e on e.profile_id = lr.profile_id and e.organization_id = lr.organization_id
      left join public.departments d on d.id = e.department_id
      where lr.organization_id = p_org and lr.status = 'approved' and lr.leave_year = yr
      group by d.name
    ) db;
  elsif is_mgr then
    select coalesce(jsonb_agg(row_to_json(tb)), '[]'::jsonb)
    into team_balances
    from (
      select
        e.profile_id,
        p.full_name,
        p.email,
        p.avatar_url,
        e.designation,
        e.employment_type,
        d.name as department_name,
        coalesce(sum(case when tx.leave_year = yr then tx.minutes else 0 end), 0)::integer as total_available_minutes,
        coalesce(abs(sum(case when tx.leave_year = yr and tx.transaction_type = 'approved_consumption' then tx.minutes else 0 end)), 0)::integer as total_used_minutes,
        exists (
          select 1 from public.employee_leave_policies elp
          where elp.organization_id = p_org and elp.profile_id = e.profile_id
            and (elp.effective_to is null or elp.effective_to >= current_date)
        ) as has_policy
      from public.employees e
      join public.profiles p on p.id = e.profile_id
      left join public.departments d on d.id = e.department_id
      left join public.leave_balance_transactions tx on tx.organization_id = e.organization_id and tx.profile_id = e.profile_id
      where e.organization_id = p_org and p.status = 'active'
        and (e.manager_id = actor or d.head_id = actor or d.corporate_manager_id = actor)
      group by e.profile_id, p.full_name, p.email, p.avatar_url, e.designation, e.employment_type, d.name
      order by p.full_name nulls last
    ) tb;
  end if;

  return jsonb_build_object(
    'year', yr,
    'has_policy', has_policy,
    'schedule_configured', schedule_configured,
    'active_policy', active_policy,
    'types', types_json,
    'balances', balances_json,
    'requests', requests_json,
    'holidays', holidays_json,
    'policies', coalesce(policies_json, '[]'::jsonb),
    'hr_stats', hr_stats,
    'team_balances', team_balances,
    'dept_breakdown', dept_breakdown
  );
end;
$$;

-- 4. Repair bulk allocation to report real errors and skipped employees
create or replace function public.prolx_bulk_allocate_leave_v2(
  p_org uuid,
  p_workspace text,
  p_profiles uuid[],
  p_type uuid,
  p_year integer,
  p_minutes integer,
  p_kind text default 'annual',
  p_reason text default 'Bulk leave allocation'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pid uuid;
  allocated_count integer := 0;
  skipped_count integer := 0;
  errors_json jsonb := '[]'::jsonb;
  batch uuid := gen_random_uuid();
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr', 'executive') then
    raise exception 'Bulk leave allocation denied' using errcode = '42501';
  end if;

  foreach pid in array p_profiles loop
    begin
      if p_kind = 'annual' and exists (
        select 1 from public.leave_allocations la
        where la.organization_id = p_org and la.profile_id = pid
          and la.leave_type_id = p_type and la.leave_year = p_year
          and la.allocation_kind = 'annual' and la.status in ('pending', 'approved')
      ) then
        skipped_count := skipped_count + 1;
        errors_json := errors_json || jsonb_build_object('profile_id', pid, 'reason', 'Annual allocation already exists for this year');
      else
        perform public.prolx_allocate_leave_v2(p_org, p_workspace, pid, p_type, p_year, p_minutes, p_kind, p_reason, null);
        allocated_count := allocated_count + 1;
      end if;
    exception when others then
      skipped_count := skipped_count + 1;
      errors_json := errors_json || jsonb_build_object('profile_id', pid, 'reason', SQLERRM);
    end;
  end loop;

  return jsonb_build_object('batch_id', batch, 'allocated', allocated_count, 'skipped', skipped_count, 'errors', errors_json);
end;
$$;

-- 5. Repair prolx_request_leave_v2 (supports manager_only workflow & min_employment_days)
create or replace function public.prolx_request_leave_v2(
  p_org uuid,
  p_type uuid,
  p_from date,
  p_to date,
  p_mode text default 'full_day',
  p_half_period text default 'morning',
  p_start_time time default null,
  p_end_time time default null,
  p_reason text default null,
  p_attachment_url text default null,
  p_handover_notes text default null,
  p_emergency_contact text default null,
  p_is_medical boolean default false
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  emp public.employees;
  lt public.leave_types;
  calc jsonb;
  req_mins integer;
  req_hours numeric;
  work_days numeric;
  excl_days integer;
  yr integer;
  avail_mins integer := 0;
  has_ledger boolean := false;
  req_id uuid;
  init_stage text;
  hr_rec record;
begin
  perform public.prolx_require('staff', p_org);

  select * into emp from public.employees where organization_id = p_org and profile_id = actor for update;
  if not found then
    raise exception 'Ask HR to set up your employee record before requesting leave' using errcode = '22023';
  end if;

  select * into lt from public.leave_types where id = p_type and organization_id = p_org and archived_at is null and is_active = true;
  if not found then
    raise exception 'Selected leave type is unavailable' using errcode = '22023';
  end if;

  if lt.min_employment_days > 0 and emp.joining_date is not null and (p_from - emp.joining_date) < lt.min_employment_days then
    raise exception 'Requires at least % days of service before requesting this leave type', lt.min_employment_days using errcode = '22023';
  end if;
  if p_mode = 'half_day' and not lt.allow_half_day then
    raise exception 'Half-day leave is not enabled for this leave type' using errcode = '22023';
  end if;
  if p_mode = 'hourly' and not lt.allow_hourly then
    raise exception 'Hourly leave is not enabled for this leave type' using errcode = '22023';
  end if;
  if lt.requires_document and length(trim(coalesce(p_attachment_url, ''))) = 0 then
    raise exception 'A supporting document is required for this leave type' using errcode = '22023';
  end if;
  if lt.advance_notice_days > 0 and p_from < current_date + lt.advance_notice_days then
    raise exception 'This leave type requires at least % days advance notice', lt.advance_notice_days using errcode = '22023';
  end if;
  if lt.max_continuous_days is not null and (p_to - p_from + 1) > lt.max_continuous_days then
    raise exception 'Request exceeds maximum continuous duration of % days', lt.max_continuous_days using errcode = '22023';
  end if;

  if exists (
    select 1 from public.leave_requests r
    where r.organization_id = p_org and r.profile_id = actor
      and r.status in ('pending', 'manager_approved', 'approved', 'clarification_requested', 'cancellation_requested')
      and r.starts_on <= p_to and r.ends_on >= p_from
  ) then
    raise exception 'These dates overlap an existing pending or approved leave request' using errcode = '22023';
  end if;

  calc := public.prolx_calculate_leave_duration(p_org, actor, p_from, p_to, p_mode, p_half_period, p_start_time, p_end_time);
  if coalesce((calc->>'schedule_configured')::boolean, false) = false then
    raise exception 'Schedule Required: ask HR to configure your work schedule before applying for leave' using errcode = '22023';
  end if;

  req_mins := (calc->>'requested_minutes')::integer;
  req_hours := (calc->>'requested_hours')::numeric;
  work_days := (calc->>'working_days')::numeric;
  excl_days := coalesce((calc->>'excluded_weekend_days')::integer, 0) + coalesce((calc->>'excluded_holiday_days')::integer, 0);

  if req_mins <= 0 then
    raise exception 'Selected dates contain no scheduled working hours' using errcode = '22023';
  end if;

  yr := extract(year from p_from)::integer;

  if lt.tracks_balance and lt.is_paid then
    select coalesce(sum(minutes), 0)::integer, count(*) > 0
    into avail_mins, has_ledger
    from public.leave_balance_transactions tx
    where tx.organization_id = p_org and tx.profile_id = actor and tx.leave_type_id = p_type and tx.leave_year = yr;

    if not has_ledger and not exists (
      select 1 from public.employee_leave_policies elp
      where elp.organization_id = p_org and elp.profile_id = actor
        and (elp.effective_to is null or elp.effective_to >= current_date)
    ) then
      raise exception 'Your leave entitlement has not been configured. Please contact HR.' using errcode = '22023';
    end if;

    if not lt.allow_negative_balance and avail_mins < req_mins then
      raise exception 'Insufficient available balance (% hours available, % hours requested). Consider Unpaid Leave or contact HR.',
        round(avail_mins / 60.0, 2), req_hours using errcode = '22023';
    end if;
  end if;

  init_stage := case
    when lt.approval_workflow in ('manager_then_hr', 'manager_only') and emp.manager_id is not null then 'manager_review'
    when lt.approval_workflow = 'auto' then 'completed'
    else 'hr_review'
  end;

  insert into public.leave_requests (
    organization_id, profile_id, user_id, leave_type_id, leave_year,
    starts_on, ends_on, start_date, end_date, hours, total_days,
    duration_mode, half_day_period, start_time, end_time,
    requested_minutes, working_days_count, excluded_days_count, schedule_snapshot,
    subject, reason, handover_notes, emergency_contact, attachment_url,
    is_medical_confidential, status, approval_stage
  ) values (
    p_org, actor, actor, p_type, yr,
    p_from, p_to, p_from, p_to, req_hours, greatest(0.5, work_days),
    p_mode, case when p_mode = 'half_day' then p_half_period else null end, p_start_time, p_end_time,
    req_mins, work_days, excl_days, calc,
    lt.name, coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Leave request'), nullif(trim(coalesce(p_handover_notes, '')), ''),
    nullif(trim(coalesce(p_emergency_contact, '')), ''), nullif(trim(coalesce(p_attachment_url, '')), ''),
    p_is_medical, case when lt.approval_workflow = 'auto' then 'approved' else 'pending' end, init_stage
  ) returning id into req_id;

  if lt.tracks_balance then
    insert into public.leave_balance_transactions (
      organization_id, profile_id, leave_type_id, leave_year, transaction_type,
      minutes, effective_date, leave_request_id, actor_id, reason
    ) values (
      p_org, actor, p_type, yr,
      case when lt.approval_workflow = 'auto' then 'approved_consumption' else 'pending_reservation' end,
      -req_mins, p_from, req_id, actor,
      case when lt.approval_workflow = 'auto' then 'Auto-approved leave consumption' else 'Pending leave reservation' end
    );
    perform public.prolx_sync_leave_balance_cache(p_org, actor, p_type, yr);
  end if;

  insert into public.leave_approval_history (leave_request_id, organization_id, actor_id, stage, action, note)
  values (req_id, p_org, actor, 'submission', 'submitted', 'Submitted ' || req_hours || ' hours (' || p_mode || ')');

  if emp.manager_id is not null and init_stage = 'manager_review' then
    insert into public.prolx_in_app_notifications (organization_id, recipient_id, title, body, category, link_path)
    values (
      p_org, emp.manager_id,
      'New leave request awaiting review',
      format('A team member requested %s (%s to %s, %s h).', lt.name, p_from, p_to, req_hours),
      'leave',
      '/dashboard/workspaces/management'
    );
  end if;

  for hr_rec in
    select distinct wr.profile_id, p.email
    from public.workspace_roles wr
    join public.profiles p on p.id = wr.profile_id
    where wr.organization_id = p_org and wr.workspace in ('hr', 'executive')
      and wr.revoked_at is null and p.status = 'active' and wr.profile_id <> actor
    limit 5
  loop
    insert into public.prolx_in_app_notifications (organization_id, recipient_id, title, body, category, link_path)
    values (
      p_org, hr_rec.profile_id,
      'Leave request submitted',
      format('Leave request for %s (%s to %s, %s h) submitted.', lt.name, p_from, p_to, req_hours),
      'leave',
      '/dashboard/workspaces/hr?section=leave'
    );
    if hr_rec.email is not null then
      insert into public.notification_outbox (organization_id, recipient_email, channel, event_key, subject, payload)
      values (
        p_org, hr_rec.email, 'email',
        'leave_requested:' || req_id::text || ':' || hr_rec.profile_id::text,
        'Leave Request Submitted (' || p_from::text || ')',
        jsonb_build_object('leave_request_id', req_id, 'leave_type', lt.name, 'starts_on', p_from, 'ends_on', p_to, 'hours', req_hours)
      ) on conflict do nothing;
    end if;
  end loop;

  perform public.prolx_audit(p_org, 'staff', 'request', 'leave_request', req_id::text, jsonb_build_object('minutes', req_mins, 'mode', p_mode));
  return req_id;
end;
$$;

-- 6. Repair prolx_review_leave_v2 (manager scope, manager_only finalization, mandatory manager review, partial-day attendance, cancellation attendance restore)
create or replace function public.prolx_review_leave_v2(
  p_org uuid,
  p_workspace text,
  p_id uuid,
  p_action text,
  p_note text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  req public.leave_requests;
  lt public.leave_types;
  emp public.employees;
  emp_email text;
  req_mins integer;
  has_res boolean := false;
  in_mgr_scope boolean := false;
  d date;
begin
  perform public.prolx_require(p_workspace, p_org);

  select * into req from public.leave_requests where organization_id = p_org and id = p_id for update;
  if not found then
    raise exception 'Leave request not found' using errcode = '22023';
  end if;

  select * into lt from public.leave_types where id = req.leave_type_id;
  select * into emp from public.employees where organization_id = p_org and profile_id = req.profile_id;
  select email into emp_email from public.profiles where id = req.profile_id;
  req_mins := coalesce(req.requested_minutes, round(coalesce(req.hours, 8) * 60)::integer);

  if p_action in ('manager_approve', 'manager_reject', 'hr_approve', 'hr_reject', 'request_clarification', 'approve_cancellation')
     and req.profile_id = actor then
    raise exception 'You cannot approve or review your own leave request' using errcode = '42501';
  end if;

  in_mgr_scope := (
    emp.manager_id = actor
    or exists (
      select 1 from public.departments dep
      where dep.id = emp.department_id and (dep.head_id = actor or dep.corporate_manager_id = actor)
    )
  );

  if p_action in ('withdraw', 'request_cancellation') then
    if req.profile_id <> actor then
      raise exception 'Only the requesting employee can perform this action' using errcode = '42501';
    end if;
  elsif p_action in ('manager_approve', 'manager_reject') then
    if p_workspace not in ('management', 'team', 'hr', 'executive') then
      raise exception 'Manager review denied' using errcode = '42501';
    end if;
    if p_workspace in ('management', 'team') and not in_mgr_scope then
      raise exception 'Employee is outside your management or department scope' using errcode = '42501';
    end if;
  elsif p_action in ('hr_approve', 'hr_reject', 'request_clarification', 'approve_cancellation', 'hr_cancel_approved') then
    if p_workspace not in ('hr', 'executive') then
      raise exception 'HR review denied' using errcode = '42501';
    end if;
  else
    raise exception 'Unsupported leave review action' using errcode = '22023';
  end if;

  if p_action = 'withdraw' then
    if req.status not in ('pending', 'manager_approved', 'clarification_requested') then
      raise exception 'Only pending leave requests can be withdrawn' using errcode = '22023';
    end if;
    if lt.tracks_balance and exists (
      select 1 from public.leave_balance_transactions
      where leave_request_id = req.id and transaction_type = 'pending_reservation'
    ) and not exists (
      select 1 from public.leave_balance_transactions
      where leave_request_id = req.id and transaction_type = 'reservation_release'
    ) then
      insert into public.leave_balance_transactions (
        organization_id, profile_id, leave_type_id, leave_year, transaction_type,
        minutes, effective_date, leave_request_id, actor_id, reason
      ) values (
        p_org, req.profile_id, req.leave_type_id, req.leave_year, 'reservation_release',
        req_mins, current_date, req.id, actor, 'Leave request withdrawn by employee'
      );
      perform public.prolx_sync_leave_balance_cache(p_org, req.profile_id, req.leave_type_id, req.leave_year);
    end if;
    update public.leave_requests set status = 'withdrawn', approval_stage = 'completed', reviewed_at = now() where id = req.id;

  elsif p_action = 'manager_approve' then
    if req.status <> 'pending' then
      raise exception 'Request is not awaiting manager review' using errcode = '22023';
    end if;

    if lt.approval_workflow = 'manager_only' then
      -- Finalize directly on manager_only workflow
      if lt.tracks_balance then
        select exists (
          select 1 from public.leave_balance_transactions
          where leave_request_id = req.id and transaction_type = 'pending_reservation'
        ) into has_res;
        if has_res and not exists (
          select 1 from public.leave_balance_transactions
          where leave_request_id = req.id and transaction_type = 'reservation_release'
        ) then
          insert into public.leave_balance_transactions (
            organization_id, profile_id, leave_type_id, leave_year, transaction_type,
            minutes, effective_date, leave_request_id, actor_id, reason
          ) values (
            p_org, req.profile_id, req.leave_type_id, req.leave_year, 'reservation_release',
            req_mins, current_date, req.id, actor, 'Converted pending reservation to manager-approved consumption'
          );
        end if;
        if not exists (
          select 1 from public.leave_balance_transactions
          where leave_request_id = req.id and transaction_type = 'approved_consumption'
        ) then
          insert into public.leave_balance_transactions (
            organization_id, profile_id, leave_type_id, leave_year, transaction_type,
            minutes, effective_date, leave_request_id, actor_id, reason
          ) values (
            p_org, req.profile_id, req.leave_type_id, req.leave_year, 'approved_consumption',
            -req_mins, req.starts_on, req.id, actor, 'Manager-approved leave consumption'
          );
        end if;
        perform public.prolx_sync_leave_balance_cache(p_org, req.profile_id, req.leave_type_id, req.leave_year);
      end if;

      update public.leave_requests set
        status = 'approved',
        approval_stage = 'completed',
        manager_reviewed_by = actor,
        manager_reviewed_at = now(),
        manager_notes = p_note,
        reviewed_by = actor,
        reviewed_at = now()
      where id = req.id;

      d := req.starts_on;
      while d <= req.ends_on loop
        if req.duration_mode in ('full_day', 'half_day') then
          update public.attendance set
            status = case when req.duration_mode = 'half_day' then 'half_day' else 'leave' end,
            tracking_status = 'Approved Leave Reconciled',
            absence_reason = null,
            notes = coalesce(notes || ' | ', '') || 'Reconciled with approved leave ' || req.id::text,
            corrected_by = actor,
            corrected_at = now(),
            correction_reason = 'Approved leave reconciliation'
          where user_id = req.profile_id and date = d and archived_at is null and status = 'absent' and auto_marked = true;
        end if;
        d := d + 1;
      end loop;
    else
      update public.leave_requests set
        status = 'manager_approved',
        approval_stage = 'hr_review',
        manager_reviewed_by = actor,
        manager_reviewed_at = now(),
        manager_notes = p_note
      where id = req.id;
    end if;

  elsif p_action in ('manager_reject', 'hr_reject') then
    if req.status not in ('pending', 'manager_approved', 'clarification_requested') then
      raise exception 'Leave request has already been resolved' using errcode = '22023';
    end if;
    if lt.tracks_balance and exists (
      select 1 from public.leave_balance_transactions
      where leave_request_id = req.id and transaction_type = 'pending_reservation'
    ) and not exists (
      select 1 from public.leave_balance_transactions
      where leave_request_id = req.id and transaction_type = 'reservation_release'
    ) then
      insert into public.leave_balance_transactions (
        organization_id, profile_id, leave_type_id, leave_year, transaction_type,
        minutes, effective_date, leave_request_id, actor_id, reason
      ) values (
        p_org, req.profile_id, req.leave_type_id, req.leave_year, 'reservation_release',
        req_mins, current_date, req.id, actor, coalesce(p_note, 'Leave request rejected')
      );
      perform public.prolx_sync_leave_balance_cache(p_org, req.profile_id, req.leave_type_id, req.leave_year);
    end if;
    update public.leave_requests set
      status = 'rejected',
      approval_stage = 'completed',
      rejection_reason = p_note,
      reviewed_by = actor,
      reviewed_at = now(),
      hr_reviewed_by = case when p_action = 'hr_reject' then actor else hr_reviewed_by end,
      hr_reviewed_at = case when p_action = 'hr_reject' then now() else hr_reviewed_at end
    where id = req.id;

  elsif p_action = 'request_clarification' then
    if req.status not in ('pending', 'manager_approved') then
      raise exception 'Cannot request clarification on resolved leave' using errcode = '22023';
    end if;
    update public.leave_requests set
      status = 'clarification_requested',
      approval_stage = 'clarification_requested',
      clarification_note = p_note
    where id = req.id;

  elsif p_action = 'hr_approve' then
    if req.status not in ('pending', 'manager_approved', 'clarification_requested') then
      raise exception 'Leave request has already been resolved' using errcode = '22023';
    end if;
    if lt.approval_workflow = 'manager_then_hr' and req.approval_stage = 'manager_review' and emp.manager_id is not null and p_workspace <> 'executive' then
      raise exception 'Manager approval is required before HR finalization' using errcode = '42501';
    end if;

    if lt.tracks_balance then
      select exists (
        select 1 from public.leave_balance_transactions
        where leave_request_id = req.id and transaction_type = 'pending_reservation'
      ) into has_res;

      if has_res and not exists (
        select 1 from public.leave_balance_transactions
        where leave_request_id = req.id and transaction_type = 'reservation_release'
      ) then
        insert into public.leave_balance_transactions (
          organization_id, profile_id, leave_type_id, leave_year, transaction_type,
          minutes, effective_date, leave_request_id, actor_id, reason
        ) values (
          p_org, req.profile_id, req.leave_type_id, req.leave_year, 'reservation_release',
          req_mins, current_date, req.id, actor, 'Converted pending reservation to approved consumption'
        );
      end if;

      if not exists (
        select 1 from public.leave_balance_transactions
        where leave_request_id = req.id and transaction_type = 'approved_consumption'
      ) then
        if not lt.allow_negative_balance and lt.is_paid then
          if (
            select coalesce(sum(minutes), 0) from public.leave_balance_transactions
            where organization_id = p_org and profile_id = req.profile_id
              and leave_type_id = req.leave_type_id and leave_year = req.leave_year
          ) < req_mins then
            raise exception 'Insufficient leave balance for approval' using errcode = '22023';
          end if;
        end if;

        insert into public.leave_balance_transactions (
          organization_id, profile_id, leave_type_id, leave_year, transaction_type,
          minutes, effective_date, leave_request_id, actor_id, reason
        ) values (
          p_org, req.profile_id, req.leave_type_id, req.leave_year, 'approved_consumption',
          -req_mins, req.starts_on, req.id, actor, 'Approved leave consumption'
        );
      end if;

      perform public.prolx_sync_leave_balance_cache(p_org, req.profile_id, req.leave_type_id, req.leave_year);
    end if;

    update public.leave_requests set
      status = 'approved',
      approval_stage = 'completed',
      hr_reviewed_by = actor,
      hr_reviewed_at = now(),
      hr_notes = p_note,
      reviewed_by = actor,
      reviewed_at = now()
    where id = req.id;

    d := req.starts_on;
    while d <= req.ends_on loop
      if req.duration_mode in ('full_day', 'half_day') then
        update public.attendance set
          status = case when req.duration_mode = 'half_day' then 'half_day' else 'leave' end,
          tracking_status = 'Approved Leave Reconciled',
          absence_reason = null,
          notes = coalesce(notes || ' | ', '') || 'Reconciled with approved leave ' || req.id::text,
          corrected_by = actor,
          corrected_at = now(),
          correction_reason = 'Approved leave reconciliation'
        where user_id = req.profile_id
          and date = d
          and archived_at is null
          and status = 'absent'
          and auto_marked = true;
      end if;
      d := d + 1;
    end loop;

  elsif p_action = 'request_cancellation' then
    if req.status <> 'approved' then
      raise exception 'Only approved leave can be requested for cancellation' using errcode = '22023';
    end if;
    update public.leave_requests set
      status = 'cancellation_requested',
      approval_stage = 'cancellation_requested',
      cancellation_reason = p_note
    where id = req.id;

  elsif p_action in ('approve_cancellation', 'hr_cancel_approved') then
    if req.status not in ('approved', 'cancellation_requested') then
      raise exception 'Leave request is not approved' using errcode = '22023';
    end if;
    if lt.tracks_balance and exists (
      select 1 from public.leave_balance_transactions
      where leave_request_id = req.id and transaction_type = 'approved_consumption'
    ) and not exists (
      select 1 from public.leave_balance_transactions
      where leave_request_id = req.id and transaction_type = 'cancellation_refund'
    ) then
      insert into public.leave_balance_transactions (
        organization_id, profile_id, leave_type_id, leave_year, transaction_type,
        minutes, effective_date, leave_request_id, actor_id, reason
      ) values (
        p_org, req.profile_id, req.leave_type_id, req.leave_year, 'cancellation_refund',
        req_mins, current_date, req.id, actor, coalesce(p_note, 'Approved leave cancelled and refunded')
      );
      perform public.prolx_sync_leave_balance_cache(p_org, req.profile_id, req.leave_type_id, req.leave_year);
    end if;
    update public.leave_requests set
      status = 'cancelled',
      approval_stage = 'completed',
      cancelled_at = now(),
      cancelled_by = actor,
      cancellation_reason = coalesce(p_note, cancellation_reason)
    where id = req.id;

    -- Restore auto-marked absences if leave was cancelled
    d := req.starts_on;
    while d <= req.ends_on loop
      update public.attendance set
        status = case when auto_marked then 'absent' else status end,
        tracking_status = case when auto_marked then 'Auto-Marked Absent' else 'Leave Cancelled' end,
        corrected_by = actor,
        corrected_at = now(),
        correction_reason = 'Leave cancellation attendance restore'
      where user_id = req.profile_id
        and date = d
        and archived_at is null
        and tracking_status in ('Approved Leave Reconciled', 'HR Leave Reconciled');
      d := d + 1;
    end loop;
  end if;

  insert into public.leave_approval_history (leave_request_id, organization_id, actor_id, stage, action, note)
  values (req.id, p_org, actor, p_workspace, p_action, p_note);

  if req.profile_id <> actor then
    insert into public.prolx_in_app_notifications (organization_id, recipient_id, title, body, category, link_path)
    values (
      p_org, req.profile_id,
      'Leave request update: ' || replace(p_action, '_', ' '),
      format('Your %s request (%s to %s) status updated.', lt.name, req.starts_on, req.ends_on),
      'leave',
      '/dashboard/workspaces/staff?section=leave'
    );
    if emp_email is not null then
      insert into public.notification_outbox (organization_id, recipient_email, channel, event_key, subject, payload)
      values (
        p_org, emp_email, 'email',
        'leave_review:' || req.id::text || ':' || p_action,
        'Leave Request Update (' || req.starts_on::text || ')',
        jsonb_build_object('leave_request_id', req.id, 'action', p_action, 'starts_on', req.starts_on, 'ends_on', req.ends_on)
      ) on conflict do nothing;
    end if;
  end if;

  perform public.prolx_audit(p_org, p_workspace, p_action, 'leave_request', req.id::text, jsonb_build_object('note', p_note));
end;
$$;

-- 7. Repair prolx_hr_manual_leave (no artificial 60m deduction on holidays/offs, validates overlaps & balance)
create or replace function public.prolx_hr_manual_leave(
  p_org uuid,
  p_workspace text,
  p_profile uuid,
  p_type uuid,
  p_from date,
  p_to date,
  p_mode text default 'full_day',
  p_reason text default 'HR recorded leave',
  p_deduct_balance boolean default true
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  lt public.leave_types;
  calc jsonb;
  req_mins integer;
  req_hours numeric;
  work_days numeric;
  yr integer;
  avail_mins integer := 0;
  req_id uuid;
  d date;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr', 'executive') then
    raise exception 'HR manual leave denied' using errcode = '42501';
  end if;
  if p_profile = actor and p_workspace <> 'executive' then
    raise exception 'Cannot record manual leave for yourself' using errcode = '42501';
  end if;

  perform 1 from public.employees e
  join public.profiles p on p.id = e.profile_id
  where e.organization_id = p_org and e.profile_id = p_profile and p.status = 'active';
  if not found then
    raise exception 'Active employee record not found' using errcode = '22023';
  end if;

  select * into lt from public.leave_types where id = p_type and organization_id = p_org and archived_at is null;
  if not found then raise exception 'Leave type not found' using errcode = '22023'; end if;

  if exists (
    select 1 from public.leave_requests r
    where r.organization_id = p_org and r.profile_id = p_profile
      and r.status in ('pending', 'manager_approved', 'approved', 'clarification_requested', 'cancellation_requested')
      and r.starts_on <= p_to and r.ends_on >= p_from
  ) then
    raise exception 'Selected dates overlap an existing pending or approved leave request' using errcode = '22023';
  end if;

  calc := public.prolx_calculate_leave_duration(p_org, p_profile, p_from, p_to, p_mode, 'morning', null, null);
  if coalesce((calc->>'schedule_configured')::boolean, false) = false then
    raise exception 'Schedule Required: configure a work schedule before recording manual leave' using errcode = '22023';
  end if;

  req_mins := (calc->>'requested_minutes')::integer;
  if req_mins <= 0 then
    raise exception 'Selected dates contain no scheduled working hours (holiday or weekly off)' using errcode = '22023';
  end if;

  req_hours := round(req_mins / 60.0, 2);
  work_days := (calc->>'working_days')::numeric;
  yr := extract(year from p_from)::integer;

  if p_deduct_balance and lt.tracks_balance and lt.is_paid and not lt.allow_negative_balance then
    select coalesce(sum(minutes), 0)::integer into avail_mins
    from public.leave_balance_transactions
    where organization_id = p_org and profile_id = p_profile and leave_type_id = p_type and leave_year = yr;
    if avail_mins < req_mins then
      raise exception 'Insufficient leave balance (% h available, % h requested)', round(avail_mins / 60.0, 2), req_hours using errcode = '22023';
    end if;
  end if;

  insert into public.leave_requests (
    organization_id, profile_id, user_id, leave_type_id, leave_year,
    starts_on, ends_on, start_date, end_date, hours, total_days,
    duration_mode, requested_minutes, working_days_count, schedule_snapshot,
    subject, reason, status, approval_stage,
    hr_reviewed_by, hr_reviewed_at, reviewed_by, reviewed_at,
    is_hr_manual, is_retrospective
  ) values (
    p_org, p_profile, p_profile, p_type, yr,
    p_from, p_to, p_from, p_to, req_hours, greatest(0.5, work_days),
    p_mode, req_mins, work_days, calc,
    lt.name, p_reason, 'approved', 'completed',
    actor, now(), actor, now(),
    true, (p_to < current_date)
  ) returning id into req_id;

  if p_deduct_balance and lt.tracks_balance then
    insert into public.leave_balance_transactions (
      organization_id, profile_id, leave_type_id, leave_year, transaction_type,
      minutes, effective_date, leave_request_id, actor_id, reason
    ) values (
      p_org, p_profile, p_type, yr, 'approved_consumption',
      -req_mins, p_from, req_id, actor, 'HR manual leave: ' || p_reason
    );
    perform public.prolx_sync_leave_balance_cache(p_org, p_profile, p_type, yr);
  end if;

  d := p_from;
  while d <= p_to loop
    if p_mode in ('full_day', 'half_day') then
      update public.attendance set
        status = case when p_mode = 'half_day' then 'half_day' else 'leave' end,
        tracking_status = 'HR Leave Reconciled',
        absence_reason = null,
        corrected_by = actor,
        corrected_at = now(),
        correction_reason = 'HR manual leave reconciliation'
      where user_id = p_profile and date = d and archived_at is null and status = 'absent';
    end if;
    d := d + 1;
  end loop;

  insert into public.leave_approval_history (leave_request_id, organization_id, actor_id, stage, action, note)
  values (req_id, p_org, actor, 'hr_manual', 'approved', p_reason);

  insert into public.prolx_in_app_notifications (organization_id, recipient_id, title, body, category, link_path)
  values (
    p_org, p_profile,
    'Leave recorded by HR',
    format('HR recorded %s (%s to %s, %s h).', lt.name, p_from, p_to, req_hours),
    'leave',
    '/dashboard/workspaces/staff?section=leave'
  );

  perform public.prolx_audit(p_org, p_workspace, 'manual_leave', 'leave_request', req_id::text, jsonb_build_object('profile', p_profile, 'minutes', req_mins));
  return req_id;
end;
$$;

commit;

