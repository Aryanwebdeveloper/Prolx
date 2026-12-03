begin;

-- ============================================================================
-- PROLX OS — Leave Management 2.0 (Policies, Ledger, Schedule Calculation,
-- Multi-Stage Approval, HR Allocations & Attendance Reconciliation)
-- ============================================================================

-- 1. Extend work_schedules with daily_minutes & unpaid_break_minutes for accurate leave math
alter table public.work_schedules
  add column if not exists daily_minutes integer not null default 480 check (daily_minutes between 60 and 1440),
  add column if not exists unpaid_break_minutes integer not null default 60 check (unpaid_break_minutes between 0 and 240),
  add column if not exists is_overnight boolean not null default false;

create table if not exists public.employee_work_schedules (
  organization_id uuid not null references public.organizations on delete cascade,
  profile_id uuid not null references public.employees (profile_id) on delete cascade,
  work_schedule_id uuid references public.work_schedules (id) on delete set null,
  custom_working_days integer[],
  custom_start_time time,
  custom_end_time time,
  custom_daily_minutes integer check (custom_daily_minutes is null or custom_daily_minutes between 60 and 1440),
  is_flexible boolean not null default false,
  effective_from date not null default current_date,
  updated_at timestamptz not null default now(),
  primary key (organization_id, profile_id)
);

alter table public.employee_work_schedules enable row level security;
revoke all on public.employee_work_schedules from public, anon, authenticated;

-- 2. Extend leave_types with full configurable metadata
alter table public.leave_types
  add column if not exists code text,
  add column if not exists description text,
  add column if not exists color text not null default '#0D9488',
  add column if not exists icon text not null default 'calendar',
  add column if not exists is_paid boolean not null default true,
  add column if not exists annual_entitlement_minutes integer not null default 0 check (annual_entitlement_minutes >= 0),
  add column if not exists accrual_method text not null default 'annual' check (accrual_method in ('annual', 'monthly', 'quarterly', 'none')),
  add column if not exists eligibility_criteria text,
  add column if not exists min_employment_days integer not null default 0 check (min_employment_days >= 0),
  add column if not exists requires_document boolean not null default false,
  add column if not exists document_after_days integer check (document_after_days is null or document_after_days >= 1),
  add column if not exists advance_notice_days integer not null default 0 check (advance_notice_days >= 0),
  add column if not exists max_continuous_days integer check (max_continuous_days is null or max_continuous_days >= 1),
  add column if not exists allow_half_day boolean not null default true,
  add column if not exists allow_hourly boolean not null default true,
  add column if not exists carry_forward_enabled boolean not null default false,
  add column if not exists max_carry_forward_minutes integer not null default 0 check (max_carry_forward_minutes >= 0),
  add column if not exists expiry_months integer check (expiry_months is null or expiry_months >= 1),
  add column if not exists allow_negative_balance boolean not null default false,
  add column if not exists approval_workflow text not null default 'manager_then_hr' check (approval_workflow in ('manager_then_hr', 'hr_only', 'manager_only', 'auto')),
  add column if not exists is_statutory boolean not null default false,
  add column if not exists is_active boolean not null default true,
  add column if not exists archived_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

-- Backfill annual_entitlement_minutes from legacy default_days_per_year if present
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'leave_types' and column_name = 'default_days_per_year'
  ) then
    execute $q$
      update public.leave_types
      set annual_entitlement_minutes = coalesce(default_days_per_year, 0) * 480
      where annual_entitlement_minutes = 0 and coalesce(default_days_per_year, 0) > 0
    $q$;
  end if;
end;
$$;

-- 3. Leave Policies & Version History
create table if not exists public.leave_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  description text,
  applicable_employment_types text[] not null default array['full_time'],
  applicable_department_ids uuid[],
  applicable_office_ids uuid[],
  leave_year_start_month integer not null default 1 check (leave_year_start_month between 1 and 12),
  leave_year_start_day integer not null default 1 check (leave_year_start_day between 1 and 28),
  proration_enabled boolean not null default true,
  effective_date date not null default current_date,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leave_policies_org_idx on public.leave_policies (organization_id, is_active);

create table if not exists public.leave_policy_versions (
  id uuid primary key default gen_random_uuid(),
  policy_id uuid not null references public.leave_policies on delete cascade,
  organization_id uuid not null references public.organizations on delete cascade,
  version_number integer not null check (version_number >= 1),
  effective_date date not null default current_date,
  rules jsonb not null default '[]'::jsonb,
  change_summary text,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (policy_id, version_number)
);

create table if not exists public.employee_leave_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  profile_id uuid not null references public.employees (profile_id) on delete cascade,
  policy_id uuid not null references public.leave_policies on delete restrict,
  policy_version_id uuid references public.leave_policy_versions on delete set null,
  effective_from date not null default current_date,
  effective_to date,
  assigned_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);
create index if not exists employee_leave_policies_active_idx
  on public.employee_leave_policies (organization_id, profile_id, effective_from desc);

-- 4. Leave Allocations (Individual & Bulk)
create table if not exists public.leave_allocations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  batch_id uuid,
  profile_id uuid not null references public.employees (profile_id) on delete cascade,
  leave_type_id uuid not null,
  leave_year integer not null check (leave_year between 2020 and 2100),
  allocation_kind text not null default 'annual' check (allocation_kind in ('annual', 'initial', 'accrual', 'carry_forward', 'compensatory', 'adjustment')),
  allocated_minutes integer not null check (allocated_minutes <> 0),
  effective_date date not null default current_date,
  expires_on date,
  reason text not null check (length(trim(reason)) >= 3),
  status text not null default 'approved' check (status in ('pending', 'approved', 'rejected', 'reversed')),
  created_by uuid references public.profiles on delete set null,
  approved_by uuid references public.profiles on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (organization_id, leave_type_id) references public.leave_types (organization_id, id)
);
create unique index if not exists leave_allocations_annual_unique
  on public.leave_allocations (organization_id, profile_id, leave_type_id, leave_year)
  where allocation_kind = 'annual' and status in ('pending', 'approved');

-- 5. Auditable Leave Balance Transaction Ledger (Canonical Units: Minutes)
create table if not exists public.leave_balance_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations on delete cascade,
  profile_id uuid not null references public.employees (profile_id) on delete cascade,
  leave_type_id uuid not null,
  leave_year integer not null default extract(year from current_date)::integer,
  transaction_type text not null check (transaction_type in (
    'initial_allocation',
    'annual_allocation',
    'accrual',
    'carry_forward',
    'manual_credit',
    'manual_debit',
    'pending_reservation',
    'approved_consumption',
    'reservation_release',
    'cancellation_refund',
    'expiry',
    'compensatory_credit',
    'authorized_correction'
  )),
  minutes integer not null check (minutes <> 0),
  effective_date date not null default current_date,
  leave_request_id uuid references public.leave_requests (id) on delete set null,
  policy_version_id uuid references public.leave_policy_versions (id) on delete set null,
  allocation_id uuid references public.leave_allocations (id) on delete set null,
  actor_id uuid references public.profiles on delete set null,
  reason text not null default 'System ledger entry',
  created_at timestamptz not null default now(),
  foreign key (organization_id, leave_type_id) references public.leave_types (organization_id, id)
);
create index if not exists leave_tx_balance_idx
  on public.leave_balance_transactions (organization_id, profile_id, leave_type_id, leave_year);
create index if not exists leave_tx_request_idx
  on public.leave_balance_transactions (leave_request_id) where leave_request_id is not null;

-- 6. Extend leave_requests & add leave_approval_history
alter table public.leave_requests
  add column if not exists leave_year integer not null default extract(year from current_date)::integer,
  add column if not exists duration_mode text not null default 'full_day' check (duration_mode in ('full_day', 'half_day', 'hourly')),
  add column if not exists half_day_period text check (half_day_period is null or half_day_period in ('morning', 'afternoon')),
  add column if not exists start_time time,
  add column if not exists end_time time,
  add column if not exists requested_minutes integer,
  add column if not exists working_days_count numeric(6,2),
  add column if not exists excluded_days_count integer not null default 0,
  add column if not exists schedule_snapshot jsonb,
  add column if not exists subject text,
  add column if not exists reason text,
  add column if not exists handover_notes text,
  add column if not exists emergency_contact text,
  add column if not exists emergency_phone text,
  add column if not exists attachment_url text,
  add column if not exists is_medical_confidential boolean not null default false,
  add column if not exists approval_stage text not null default 'hr_review',
  add column if not exists manager_reviewed_by uuid references public.profiles on delete set null,
  add column if not exists manager_reviewed_at timestamptz,
  add column if not exists manager_notes text,
  add column if not exists hr_reviewed_by uuid references public.profiles on delete set null,
  add column if not exists hr_reviewed_at timestamptz,
  add column if not exists hr_notes text,
  add column if not exists clarification_note text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references public.profiles on delete set null,
  add column if not exists cancellation_reason text,
  add column if not exists is_hr_manual boolean not null default false,
  add column if not exists is_retrospective boolean not null default false,
  add column if not exists policy_version_id uuid references public.leave_policy_versions on delete set null;

-- Expand status check constraint on leave_requests to support full lifecycle
do $$
declare
  c_name text;
begin
  for c_name in
    select conname from pg_constraint
    where conrelid = 'public.leave_requests'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%status%'
  loop
    execute format('alter table public.leave_requests drop constraint if exists %I', c_name);
  end loop;
end;
$$;

alter table public.leave_requests
  add constraint leave_requests_status_check
  check (status in ('pending', 'manager_approved', 'approved', 'rejected', 'clarification_requested', 'cancellation_requested', 'cancelled', 'withdrawn'));

create table if not exists public.leave_approval_history (
  id uuid primary key default gen_random_uuid(),
  leave_request_id uuid not null references public.leave_requests on delete cascade,
  organization_id uuid not null references public.organizations on delete cascade,
  actor_id uuid references public.profiles on delete set null,
  stage text not null,
  action text not null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists leave_approval_history_req_idx on public.leave_approval_history (leave_request_id, created_at);

alter table public.leave_policies enable row level security;
alter table public.leave_policy_versions enable row level security;
alter table public.employee_leave_policies enable row level security;
alter table public.leave_allocations enable row level security;
alter table public.leave_balance_transactions enable row level security;
alter table public.leave_approval_history enable row level security;

revoke all on public.leave_policies, public.leave_policy_versions, public.employee_leave_policies,
  public.leave_allocations, public.leave_balance_transactions, public.leave_approval_history
  from public, anon, authenticated;

-- 7. Safely backfill existing leave_requests.requested_minutes and ledger without altering historical hours
update public.leave_requests
set
  requested_minutes = coalesce(requested_minutes, round(coalesce(hours, 8) * 60)::integer),
  leave_year = coalesce(leave_year, extract(year from starts_on)::integer),
  approval_stage = case when status in ('approved', 'rejected', 'withdrawn', 'cancelled') then 'completed' else approval_stage end
where requested_minutes is null;

-- Backfill existing leave_balances into ledger only if ledger is empty for that (org, profile, type, year)
do $$
declare
  rec record;
  yr integer;
  init_mins integer;
  used_mins integer;
begin
  for rec in select * from public.leave_balances loop
    yr := extract(year from current_date)::integer;
    if not exists (
      select 1 from public.leave_balance_transactions tx
      where tx.organization_id = rec.organization_id
        and tx.profile_id = rec.profile_id
        and tx.leave_type_id = rec.leave_type_id
        and tx.leave_year = yr
    ) then
      init_mins := round(coalesce(rec.available_hours, 0) * 60)::integer;
      -- Account for approved requests in the same year if legacy total_days was tracked
      select coalesce(sum(round(coalesce(lr.hours, 0) * 60)::integer), 0) into used_mins
      from public.leave_requests lr
      where lr.organization_id = rec.organization_id
        and lr.profile_id = rec.profile_id
        and lr.leave_type_id = rec.leave_type_id
        and lr.status = 'approved'
        and extract(year from lr.starts_on)::integer = yr;

      if (init_mins + used_mins) > 0 then
        insert into public.leave_balance_transactions (
          organization_id, profile_id, leave_type_id, leave_year,
          transaction_type, minutes, effective_date, reason
        ) values (
          rec.organization_id, rec.profile_id, rec.leave_type_id, yr,
          'initial_allocation', init_mins + used_mins, current_date, 'Backfilled from legacy leave_balances'
        );
      end if;
      if used_mins > 0 then
        insert into public.leave_balance_transactions (
          organization_id, profile_id, leave_type_id, leave_year,
          transaction_type, minutes, effective_date, reason
        ) values (
          rec.organization_id, rec.profile_id, rec.leave_type_id, yr,
          'approved_consumption', -used_mins, current_date, 'Backfilled historical approved leave consumption'
        );
      end if;
    end if;
  end loop;
end;
$$;

-- 8. Helper: Sync materialized leave_balances cache from immutable ledger
create or replace function public.prolx_sync_leave_balance_cache(
  p_org uuid,
  p_profile uuid,
  p_type uuid,
  p_year integer
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  avail_mins integer := 0;
begin
  select coalesce(sum(minutes), 0)::integer into avail_mins
  from public.leave_balance_transactions
  where organization_id = p_org
    and profile_id = p_profile
    and leave_type_id = p_type
    and leave_year = p_year;

  insert into public.leave_balances (organization_id, profile_id, leave_type_id, available_hours)
  values (p_org, p_profile, p_type, greatest(0, round(avail_mins / 60.0, 2)))
  on conflict (organization_id, profile_id, leave_type_id) do update
    set available_hours = greatest(0, round(avail_mins / 60.0, 2));

  return avail_mins;
end;
$$;

-- 9. Automatic Work-Schedule & Holiday Leave Duration Calculator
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
  emp public.employees;
  ws public.work_schedules;
  ews public.employee_work_schedules;
  working_days integer[] := array[1,2,3,4,5];
  daily_mins integer := 480;
  sched_name text := 'Standard Schedule';
  d date;
  iso_dow integer;
  cal_days integer := 0;
  work_days numeric := 0;
  off_days integer := 0;
  holiday_days integer := 0;
  half_holiday_days integer := 0;
  total_mins integer := 0;
  day_mins integer := 0;
  is_hol boolean := false;
  hol_half boolean := false;
  breakdown jsonb := '[]'::jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'Invalid leave date range' using errcode = '22023';
  end if;

  select * into emp from public.employees where organization_id = p_org and profile_id = p_profile;
  select * into ews from public.employee_work_schedules where organization_id = p_org and profile_id = p_profile;

  if ews.work_schedule_id is not null then
    select * into ws from public.work_schedules where id = ews.work_schedule_id and organization_id = p_org;
  end if;
  if ws.id is null then
    select * into ws from public.work_schedules where organization_id = p_org and is_default = true limit 1;
  end if;

  if ws.id is not null then
    working_days := coalesce(ews.custom_working_days, ws.working_days, array[1,2,3,4,5]);
    daily_mins := coalesce(ews.custom_daily_minutes, ws.daily_minutes, 480);
    sched_name := ws.name;
  elsif ews.custom_working_days is not null then
    working_days := ews.custom_working_days;
    daily_mins := coalesce(ews.custom_daily_minutes, 480);
  end if;

  if p_mode = 'hourly' then
    if p_from <> p_to then
      raise exception 'Hourly leave must be within a single date' using errcode = '22023';
    end if;
    if p_start_time is null or p_end_time is null or p_end_time <= p_start_time then
      raise exception 'Select valid start and end times for hourly leave' using errcode = '22023';
    end if;
    iso_dow := extract(isodow from p_from)::integer;
    select exists (
      select 1 from public.holidays h
      where h.organization_id = p_org and p_from between h.starts_on and h.ends_on and not h.is_half_day
        and (h.office_id is null or h.office_id = emp.office_id)
        and (h.department_id is null or h.department_id = emp.department_id)
    ) into is_hol;

    if not (iso_dow = any(working_days)) or is_hol then
      total_mins := 0;
    else
      total_mins := least(daily_mins, greatest(15, floor(extract(epoch from (p_end_time - p_start_time)) / 60)::integer));
      work_days := round(total_mins::numeric / daily_mins, 2);
    end if;
    return jsonb_build_object(
      'calendar_days', 1,
      'working_days', work_days,
      'excluded_weekend_days', case when not (iso_dow = any(working_days)) then 1 else 0 end,
      'excluded_holiday_days', case when is_hol then 1 else 0 end,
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

-- 10. Leave Management 2.0 Dashboard & Ledger Read RPC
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
  active_policy jsonb;
  balances_json jsonb;
  types_json jsonb;
  requests_json jsonb;
  holidays_json jsonb;
  policies_json jsonb;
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
      -- Mask confidential medical reason/attachments from non-HR managers unless own request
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
        or (is_mgr and e.manager_id = actor)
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
    select coalesce(jsonb_agg(row_to_json(pol_row) order by pol_row.created_at desc), '[]'::jsonb)
    into policies_json
    from (
      select lp.id, lp.name, lp.description, lp.applicable_employment_types, lp.leave_year_start_month,
        lp.proration_enabled, lp.effective_date, lp.is_active,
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
      where e.organization_id = p_org and p.status = 'active'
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
  end if;

  return jsonb_build_object(
    'year', yr,
    'has_policy', has_policy,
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

-- 11. Configurable Leave Type CRUD RPC
create or replace function public.prolx_save_leave_type_v2(
  p_org uuid,
  p_workspace text,
  p_id uuid default null,
  p_payload jsonb default '{}'::jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  result_id uuid;
  v_name text := trim(coalesce(p_payload->>'name', ''));
  v_is_paid boolean := coalesce((p_payload->>'is_paid')::boolean, true);
  v_tracks boolean := coalesce((p_payload->>'tracks_balance')::boolean, true);
  v_annual_mins integer := greatest(0, coalesce((p_payload->>'annual_entitlement_minutes')::integer, 0));
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr', 'executive') then
    raise exception 'Leave configuration denied' using errcode = '42501';
  end if;
  if length(v_name) < 1 or length(v_name) > 80 then
    raise exception 'Leave type name is required (1-80 chars)' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.leave_types (
      organization_id, name, code, description, color, icon, is_paid, tracks_balance,
      annual_entitlement_minutes, accrual_method, min_employment_days, requires_document,
      advance_notice_days, max_continuous_days, allow_half_day, allow_hourly,
      carry_forward_enabled, max_carry_forward_minutes, expiry_months,
      allow_negative_balance, approval_workflow, is_active
    ) values (
      p_org,
      v_name,
      nullif(trim(coalesce(p_payload->>'code', '')), ''),
      nullif(trim(coalesce(p_payload->>'description', '')), ''),
      coalesce(nullif(trim(coalesce(p_payload->>'color', '')), ''), '#0D9488'),
      coalesce(nullif(trim(coalesce(p_payload->>'icon', '')), ''), 'calendar'),
      v_is_paid,
      v_tracks,
      v_annual_mins,
      coalesce(nullif(p_payload->>'accrual_method', ''), 'annual'),
      greatest(0, coalesce((p_payload->>'min_employment_days')::integer, 0)),
      coalesce((p_payload->>'requires_document')::boolean, false),
      greatest(0, coalesce((p_payload->>'advance_notice_days')::integer, 0)),
      nullif(coalesce((p_payload->>'max_continuous_days')::integer, 0), 0),
      coalesce((p_payload->>'allow_half_day')::boolean, true),
      coalesce((p_payload->>'allow_hourly')::boolean, true),
      coalesce((p_payload->>'carry_forward_enabled')::boolean, false),
      greatest(0, coalesce((p_payload->>'max_carry_forward_minutes')::integer, 0)),
      nullif(coalesce((p_payload->>'expiry_months')::integer, 0), 0),
      coalesce((p_payload->>'allow_negative_balance')::boolean, false),
      coalesce(nullif(p_payload->>'approval_workflow', ''), 'manager_then_hr'),
      coalesce((p_payload->>'is_active')::boolean, true)
    ) returning id into result_id;
  else
    update public.leave_types set
      name = v_name,
      code = coalesce(nullif(trim(coalesce(p_payload->>'code', '')), ''), code),
      description = nullif(trim(coalesce(p_payload->>'description', '')), ''),
      color = coalesce(nullif(trim(coalesce(p_payload->>'color', '')), ''), color),
      icon = coalesce(nullif(trim(coalesce(p_payload->>'icon', '')), ''), icon),
      is_paid = v_is_paid,
      tracks_balance = v_tracks,
      annual_entitlement_minutes = v_annual_mins,
      accrual_method = coalesce(nullif(p_payload->>'accrual_method', ''), accrual_method),
      min_employment_days = greatest(0, coalesce((p_payload->>'min_employment_days')::integer, min_employment_days)),
      requires_document = coalesce((p_payload->>'requires_document')::boolean, requires_document),
      advance_notice_days = greatest(0, coalesce((p_payload->>'advance_notice_days')::integer, advance_notice_days)),
      max_continuous_days = nullif(coalesce((p_payload->>'max_continuous_days')::integer, 0), 0),
      allow_half_day = coalesce((p_payload->>'allow_half_day')::boolean, allow_half_day),
      allow_hourly = coalesce((p_payload->>'allow_hourly')::boolean, allow_hourly),
      carry_forward_enabled = coalesce((p_payload->>'carry_forward_enabled')::boolean, carry_forward_enabled),
      max_carry_forward_minutes = greatest(0, coalesce((p_payload->>'max_carry_forward_minutes')::integer, max_carry_forward_minutes)),
      allow_negative_balance = coalesce((p_payload->>'allow_negative_balance')::boolean, allow_negative_balance),
      approval_workflow = coalesce(nullif(p_payload->>'approval_workflow', ''), approval_workflow),
      is_active = coalesce((p_payload->>'is_active')::boolean, is_active),
      archived_at = case when coalesce((p_payload->>'archive')::boolean, false) then now() else archived_at end,
      updated_at = now()
    where id = p_id and organization_id = p_org
    returning id into result_id;
    if result_id is null then raise exception 'Leave type not found' using errcode = '22023'; end if;
  end if;

  perform public.prolx_audit(p_org, p_workspace, case when p_id is null then 'create' else 'update' end, 'leave_type', result_id::text, jsonb_build_object('name', v_name));
  return result_id;
end;
$$;

-- 12. Leave Policy & Assignment RPCs
create or replace function public.prolx_save_leave_policy(
  p_org uuid,
  p_workspace text,
  p_id uuid default null,
  p_payload jsonb default '{}'::jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  pol_id uuid;
  ver_num integer := 1;
  ver_id uuid;
  v_name text := trim(coalesce(p_payload->>'name', ''));
  v_emp_types text[] := coalesce(array(select jsonb_array_elements_text(p_payload->'applicable_employment_types')), array['full_time']);
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr', 'executive') then
    raise exception 'Leave policy management denied' using errcode = '42501';
  end if;
  if length(v_name) < 2 then
    raise exception 'Policy name is required' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.leave_policies (
      organization_id, name, description, applicable_employment_types,
      leave_year_start_month, leave_year_start_day, proration_enabled,
      effective_date, is_active, created_by
    ) values (
      p_org, v_name, nullif(trim(coalesce(p_payload->>'description', '')), ''),
      v_emp_types,
      greatest(1, least(12, coalesce((p_payload->>'leave_year_start_month')::integer, 1))),
      greatest(1, least(28, coalesce((p_payload->>'leave_year_start_day')::integer, 1))),
      coalesce((p_payload->>'proration_enabled')::boolean, true),
      coalesce((p_payload->>'effective_date')::date, current_date),
      coalesce((p_payload->>'is_active')::boolean, true),
      auth.uid()
    ) returning id into pol_id;
  else
    update public.leave_policies set
      name = v_name,
      description = nullif(trim(coalesce(p_payload->>'description', '')), ''),
      applicable_employment_types = v_emp_types,
      proration_enabled = coalesce((p_payload->>'proration_enabled')::boolean, proration_enabled),
      is_active = coalesce((p_payload->>'is_active')::boolean, is_active),
      updated_at = now()
    where id = p_id and organization_id = p_org
    returning id into pol_id;
    if pol_id is null then raise exception 'Leave policy not found' using errcode = '22023'; end if;

    select coalesce(max(version_number), 0) + 1 into ver_num
    from public.leave_policy_versions where policy_id = pol_id;
  end if;

  insert into public.leave_policy_versions (
    policy_id, organization_id, version_number, effective_date, rules, change_summary, created_by
  ) values (
    pol_id, p_org, ver_num,
    coalesce((p_payload->>'effective_date')::date, current_date),
    coalesce(p_payload->'rules', '[]'::jsonb),
    coalesce(p_payload->>'change_summary', 'Policy version ' || ver_num),
    auth.uid()
  ) returning id into ver_id;

  perform public.prolx_audit(p_org, p_workspace, 'save', 'leave_policy', pol_id::text, jsonb_build_object('version', ver_num));
  return pol_id;
end;
$$;

create or replace function public.prolx_assign_leave_policy(
  p_org uuid,
  p_workspace text,
  p_profile uuid,
  p_policy_id uuid,
  p_effective_from date default current_date
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  ver_id uuid;
  assign_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr', 'executive') then
    raise exception 'Policy assignment denied' using errcode = '42501';
  end if;

  select id into ver_id from public.leave_policy_versions
  where policy_id = p_policy_id and organization_id = p_org
  order by version_number desc limit 1;

  update public.employee_leave_policies
  set effective_to = greatest(effective_from, p_effective_from - 1)
  where organization_id = p_org and profile_id = p_profile and effective_to is null;

  insert into public.employee_leave_policies (
    organization_id, profile_id, policy_id, policy_version_id, effective_from, assigned_by
  ) values (
    p_org, p_profile, p_policy_id, ver_id, p_effective_from, auth.uid()
  ) returning id into assign_id;

  perform public.prolx_audit(p_org, p_workspace, 'assign', 'employee_leave_policy', p_profile::text, jsonb_build_object('policy_id', p_policy_id));
  return assign_id;
end;
$$;

-- 13. Individual & Bulk Leave Allocation RPCs (Ledger-Backed)
create or replace function public.prolx_allocate_leave_v2(
  p_org uuid,
  p_workspace text,
  p_profile uuid,
  p_type uuid,
  p_year integer,
  p_minutes integer,
  p_kind text default 'annual',
  p_reason text default 'Annual leave entitlement allocation',
  p_expires_on date default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  alloc_id uuid;
  tx_type text;
begin
  perform public.prolx_require(p_workspace, p_org);
  if p_workspace not in ('hr', 'executive') then
    raise exception 'Leave allocation denied' using errcode = '42501';
  end if;
  if p_profile = auth.uid() and p_workspace <> 'executive' then
    raise exception 'Self-allocation requires executive authorization' using errcode = '42501';
  end if;
  if p_minutes is null or p_minutes = 0 or abs(p_minutes) > 44640 then
    raise exception 'Invalid allocation quantity' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Allocation reason is required' using errcode = '22023';
  end if;

  perform 1 from public.employees e
  join public.profiles p on p.id = e.profile_id
  where e.organization_id = p_org and e.profile_id = p_profile and p.status = 'active'
  for update;
  if not found then
    raise exception 'Active employee record not found' using errcode = '22023';
  end if;

  if p_kind = 'annual' and exists (
    select 1 from public.leave_allocations la
    where la.organization_id = p_org and la.profile_id = p_profile
      and la.leave_type_id = p_type and la.leave_year = p_year
      and la.allocation_kind = 'annual' and la.status in ('pending', 'approved')
  ) then
    raise exception 'Annual allocation already exists for this employee, leave type, and year' using errcode = '23505';
  end if;

  tx_type := case p_kind
    when 'annual' then 'annual_allocation'
    when 'initial' then 'initial_allocation'
    when 'accrual' then 'accrual'
    when 'carry_forward' then 'carry_forward'
    when 'compensatory' then 'compensatory_credit'
    else case when p_minutes > 0 then 'manual_credit' else 'manual_debit' end
  end;

  insert into public.leave_allocations (
    organization_id, profile_id, leave_type_id, leave_year, allocation_kind,
    allocated_minutes, effective_date, expires_on, reason, status, created_by, approved_by, approved_at
  ) values (
    p_org, p_profile, p_type, p_year, p_kind,
    p_minutes, current_date, p_expires_on, trim(p_reason), 'approved', auth.uid(), auth.uid(), now()
  ) returning id into alloc_id;

  insert into public.leave_balance_transactions (
    organization_id, profile_id, leave_type_id, leave_year, transaction_type,
    minutes, effective_date, allocation_id, actor_id, reason
  ) values (
    p_org, p_profile, p_type, p_year, tx_type,
    p_minutes, current_date, alloc_id, auth.uid(), trim(p_reason)
  );

  perform public.prolx_sync_leave_balance_cache(p_org, p_profile, p_type, p_year);

  insert into public.prolx_in_app_notifications (organization_id, recipient_id, title, body, category, link_path)
  values (
    p_org, p_profile,
    'Leave entitlement updated',
    format('HR recorded a %s of %s hours for %s.', p_kind, round(p_minutes / 60.0, 2), p_year),
    'leave',
    '/dashboard/workspaces/staff?section=leave'
  );

  perform public.prolx_audit(p_org, p_workspace, 'allocate', 'leave_allocation', alloc_id::text, jsonb_build_object('profile', p_profile, 'minutes', p_minutes, 'year', p_year));
  return alloc_id;
end;
$$;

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
      else
        perform public.prolx_allocate_leave_v2(p_org, p_workspace, pid, p_type, p_year, p_minutes, p_kind, p_reason, null);
        allocated_count := allocated_count + 1;
      end if;
    exception when others then
      skipped_count := skipped_count + 1;
    end;
  end loop;

  return jsonb_build_object('batch_id', batch, 'allocated', allocated_count, 'skipped', skipped_count);
end;
$$;

-- 14. Leave Request Submission V2 (Schedule-aware, Atomic Pending Reservation)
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
    when lt.approval_workflow = 'manager_then_hr' and emp.manager_id is not null then 'manager_review'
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
    lt.name, nullif(trim(coalesce(p_reason, '')), ''), nullif(trim(coalesce(p_handover_notes, '')), ''),
    nullif(trim(coalesce(p_emergency_contact, '')), ''), nullif(trim(coalesce(p_attachment_url, '')), ''),
    p_is_medical, case when lt.approval_workflow = 'auto' then 'approved' else 'pending' end, init_stage
  ) returning id into req_id;

  -- Reserve pending entitlement atomically (or consume immediately if auto-approved)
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

  -- Notify reporting manager or HR without exposing confidential medical details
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

-- 15. Multi-Stage Leave Review, Approval, Rejection, Cancellation & Attendance Reconciliation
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

  -- Strict self-approval guard
  if p_action in ('manager_approve', 'manager_reject', 'hr_approve', 'hr_reject', 'request_clarification', 'approve_cancellation')
     and req.profile_id = actor then
    raise exception 'You cannot approve or review your own leave request' using errcode = '42501';
  end if;

  -- Authorization check per action
  if p_action in ('withdraw', 'request_cancellation') then
    if req.profile_id <> actor then
      raise exception 'Only the requesting employee can perform this action' using errcode = '42501';
    end if;
  elsif p_action in ('manager_approve', 'manager_reject') then
    if p_workspace not in ('management', 'team', 'hr', 'executive') then
      raise exception 'Manager review denied' using errcode = '42501';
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
    update public.leave_requests set
      status = 'manager_approved',
      approval_stage = 'hr_review',
      manager_reviewed_by = actor,
      manager_reviewed_at = now(),
      manager_notes = p_note
    where id = req.id;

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

    if lt.tracks_balance then
      select exists (
        select 1 from public.leave_balance_transactions
        where leave_request_id = req.id and transaction_type = 'pending_reservation'
      ) into has_res;

      if has_res and not exists (
        select 1 from public.leave_balance_transactions
        where leave_request_id = req.id and transaction_type = 'reservation_release'
      ) then
        -- Convert reservation to consumption without double-deducting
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

    -- Reconcile any auto-marked absence records on approved leave dates without fabricating check-in/out
    d := req.starts_on;
    while d <= req.ends_on loop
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

-- 16. HR Manual / Retrospective Leave Recording RPC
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

  select * into lt from public.leave_types where id = p_type and organization_id = p_org;
  if not found then raise exception 'Leave type not found' using errcode = '22023'; end if;

  calc := public.prolx_calculate_leave_duration(p_org, p_profile, p_from, p_to, p_mode, 'morning', null, null);
  req_mins := greatest(60, (calc->>'requested_minutes')::integer);
  req_hours := round(req_mins / 60.0, 2);
  work_days := greatest(0.5, (calc->>'working_days')::numeric);
  yr := extract(year from p_from)::integer;

  insert into public.leave_requests (
    organization_id, profile_id, user_id, leave_type_id, leave_year,
    starts_on, ends_on, start_date, end_date, hours, total_days,
    duration_mode, requested_minutes, working_days_count, schedule_snapshot,
    subject, reason, status, approval_stage,
    hr_reviewed_by, hr_reviewed_at, reviewed_by, reviewed_at,
    is_hr_manual, is_retrospective
  ) values (
    p_org, p_profile, p_profile, p_type, yr,
    p_from, p_to, p_from, p_to, req_hours, work_days,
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

  -- Reconcile any auto-marked absences
  d := p_from;
  while d <= p_to loop
    update public.attendance set
      status = case when p_mode = 'half_day' then 'half_day' else 'leave' end,
      tracking_status = 'HR Leave Reconciled',
      absence_reason = null,
      corrected_by = actor,
      corrected_at = now(),
      correction_reason = 'HR manual leave reconciliation'
    where user_id = p_profile and date = d and archived_at is null and status = 'absent';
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

-- 17. Update legacy prolx_review_leave & prolx_request_leave to delegate cleanly
create or replace function public.prolx_request_leave(p_org uuid, p_type uuid, p_from date, p_to date, p_hours numeric)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  return public.prolx_request_leave_v2(p_org, p_type, p_from, p_to, 'full_day', 'morning', null, null, null, null, null, null, false);
end;
$$;

create or replace function public.prolx_review_leave(p_org uuid, p_workspace text, p_id uuid, p_outcome text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  mapped_action text;
begin
  mapped_action := case p_outcome
    when 'approved' then 'hr_approve'
    when 'rejected' then 'hr_reject'
    when 'withdrawn' then 'withdraw'
    else p_outcome
  end;
  perform public.prolx_review_leave_v2(p_org, p_workspace, p_id, mapped_action, null);
end;
$$;

-- 18. Grants
revoke all on function
  public.prolx_sync_leave_balance_cache(uuid, uuid, uuid, integer),
  public.prolx_calculate_leave_duration(uuid, uuid, date, date, text, text, time, time),
  public.prolx_leave_dashboard_data(uuid, text, integer),
  public.prolx_save_leave_type_v2(uuid, text, uuid, jsonb),
  public.prolx_save_leave_policy(uuid, text, uuid, jsonb),
  public.prolx_assign_leave_policy(uuid, text, uuid, uuid, date),
  public.prolx_allocate_leave_v2(uuid, text, uuid, uuid, integer, integer, text, text, date),
  public.prolx_bulk_allocate_leave_v2(uuid, text, uuid[], uuid, integer, integer, text, text),
  public.prolx_request_leave_v2(uuid, uuid, date, date, text, text, time, time, text, text, text, text, boolean),
  public.prolx_review_leave_v2(uuid, text, uuid, text, text),
  public.prolx_hr_manual_leave(uuid, text, uuid, uuid, date, date, text, text, boolean)
from public, anon, authenticated;

grant execute on function
  public.prolx_calculate_leave_duration(uuid, uuid, date, date, text, text, time, time),
  public.prolx_leave_dashboard_data(uuid, text, integer),
  public.prolx_save_leave_type_v2(uuid, text, uuid, jsonb),
  public.prolx_save_leave_policy(uuid, text, uuid, jsonb),
  public.prolx_assign_leave_policy(uuid, text, uuid, uuid, date),
  public.prolx_allocate_leave_v2(uuid, text, uuid, uuid, integer, integer, text, text, date),
  public.prolx_bulk_allocate_leave_v2(uuid, text, uuid[], uuid, integer, integer, text, text),
  public.prolx_request_leave_v2(uuid, uuid, date, date, text, text, time, time, text, text, text, text, boolean),
  public.prolx_review_leave_v2(uuid, text, uuid, text, text),
  public.prolx_hr_manual_leave(uuid, text, uuid, uuid, date, date, text, text, boolean)
to authenticated;

commit;

