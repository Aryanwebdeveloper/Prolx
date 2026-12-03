-- Migration 0025: Automatic Leave Policy, Idempotent Allocation, Monthly Renewal & Simplified Categories
begin;

-- ============================================================================
-- 1. SCHEMA EXTENSIONS FOR RENEWAL FREQUENCIES & DEFAULT POLICY
-- ============================================================================
alter table public.leave_types
  add column if not exists renewal_frequency text not null default 'yearly',
  add column if not exists auto_allocate boolean not null default true,
  add column if not exists is_primary boolean not null default false,
  add column if not exists expires_unused boolean not null default false,
  add column if not exists display_order integer not null default 50;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.leave_types'::regclass
      and conname = 'leave_types_renewal_frequency_check'
  ) then
    alter table public.leave_types
      add constraint leave_types_renewal_frequency_check
      check (renewal_frequency in ('weekly', 'monthly', 'quarterly', 'yearly', 'anniversary', 'manual'));
  end if;
end;
$$;

alter table public.leave_policies
  add column if not exists auto_allocate_enabled boolean not null default true,
  add column if not exists is_default boolean not null default false,
  add column if not exists notify_on_renewal boolean not null default true;

alter table public.leave_allocations
  add column if not exists period_key text;

update public.leave_allocations
set period_key = leave_year::text
where period_key is null;

create unique index if not exists leave_allocations_idempotent_period_idx
  on public.leave_allocations (organization_id, profile_id, leave_type_id, period_key)
  where period_key is not null and status in ('pending', 'approved');

-- Expand job_runs_job_name_check to allow leave-renewal
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.job_runs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%job_name%'
  loop
    execute format('alter table public.job_runs drop constraint if exists %I', c.conname);
  end loop;
end;
$$;

alter table public.job_runs
  add constraint job_runs_job_name_check
  check (job_name in ('attendance-sweep', 'publish-blog', 'absence-check', 'leave-renewal'));

-- ============================================================================
-- 2. NORMALIZE LEAVE TYPES (5 PRIMARY + SPECIAL + ARCHIVE LEGACY WFH/HALF-DAY)
-- ============================================================================
do $$
declare
  v_org uuid;
  v_al uuid;
  v_cl uuid;
  v_sl uuid;
  v_el uuid;
  v_ul uuid;
  v_pol uuid;
  v_ver uuid;
  v_rules jsonb;
begin
  select id into v_org from public.organizations where slug = 'prolx' limit 1;
  if v_org is null then return; end if;

  -- Archive Half Day & Work From Home from new applications while preserving historical records
  update public.leave_types
  set is_active = false,
      is_primary = false,
      auto_allocate = false,
      archived_at = coalesce(archived_at, now())
  where organization_id = v_org
    and (code in ('HD', 'WFH') or lower(trim(name)) in ('half day', 'work from home'));

  -- 1. Annual Leave: 14 days (6720 mins), Paid, Yearly
  update public.leave_types
  set name = 'Annual Leave',
      code = 'AL',
      is_paid = true,
      tracks_balance = true,
      annual_entitlement_minutes = greatest(annual_entitlement_minutes, 6720),
      accrual_method = 'annual',
      renewal_frequency = 'yearly',
      auto_allocate = true,
      is_primary = true,
      expires_unused = false,
      carry_forward_enabled = true,
      max_carry_forward_minutes = greatest(max_carry_forward_minutes, 3360),
      allow_half_day = true,
      allow_hourly = true,
      is_active = true,
      archived_at = null,
      display_order = 1
  where organization_id = v_org and (code = 'AL' or lower(trim(name)) = 'annual leave')
  returning id into v_al;

  if v_al is null then
    insert into public.leave_types (
      organization_id, name, code, color, icon, is_paid, tracks_balance,
      annual_entitlement_minutes, accrual_method, renewal_frequency, auto_allocate,
      is_primary, expires_unused, carry_forward_enabled, max_carry_forward_minutes,
      allow_half_day, allow_hourly, approval_workflow, is_active, display_order
    ) values (
      v_org, 'Annual Leave', 'AL', '#008C83', 'calendar', true, true,
      6720, 'annual', 'yearly', true,
      true, false, true, 3360,
      true, true, 'manager_then_hr', true, 1
    ) returning id into v_al;
  end if;

  -- 2. Casual Leave: 10 days (4800 mins), Paid, Yearly
  update public.leave_types
  set name = 'Casual Leave',
      code = 'CL',
      is_paid = true,
      tracks_balance = true,
      annual_entitlement_minutes = greatest(annual_entitlement_minutes, 4800),
      accrual_method = 'annual',
      renewal_frequency = 'yearly',
      auto_allocate = true,
      is_primary = true,
      expires_unused = false,
      allow_half_day = true,
      allow_hourly = true,
      is_active = true,
      archived_at = null,
      display_order = 2
  where organization_id = v_org and (code = 'CL' or lower(trim(name)) = 'casual leave')
  returning id into v_cl;

  if v_cl is null then
    insert into public.leave_types (
      organization_id, name, code, color, icon, is_paid, tracks_balance,
      annual_entitlement_minutes, accrual_method, renewal_frequency, auto_allocate,
      is_primary, expires_unused, allow_half_day, allow_hourly, approval_workflow, is_active, display_order
    ) values (
      v_org, 'Casual Leave', 'CL', '#0284C7', 'sun', true, true,
      4800, 'annual', 'yearly', true,
      true, false, true, true, 'manager_then_hr', true, 2
    ) returning id into v_cl;
  end if;

  -- 3. Sick Leave: 8 days (3840 mins), Paid, Yearly (preserve higher existing entitlement if already > 3840)
  update public.leave_types
  set name = 'Sick Leave',
      code = 'SL',
      is_paid = true,
      tracks_balance = true,
      annual_entitlement_minutes = greatest(annual_entitlement_minutes, 3840),
      accrual_method = 'annual',
      renewal_frequency = 'yearly',
      auto_allocate = true,
      is_primary = true,
      expires_unused = false,
      carry_forward_enabled = true,
      allow_half_day = true,
      allow_hourly = true,
      is_active = true,
      archived_at = null,
      display_order = 3
  where organization_id = v_org and (code = 'SL' or lower(trim(name)) = 'sick leave')
  returning id into v_sl;

  if v_sl is null then
    insert into public.leave_types (
      organization_id, name, code, color, icon, is_paid, tracks_balance,
      annual_entitlement_minutes, accrual_method, renewal_frequency, auto_allocate,
      is_primary, expires_unused, carry_forward_enabled, allow_half_day, allow_hourly,
      approval_workflow, is_active, display_order
    ) values (
      v_org, 'Sick Leave', 'SL', '#7C3AED', 'heart-pulse', true, true,
      3840, 'annual', 'yearly', true,
      true, false, true, true, true, 'manager_then_hr', true, 3
    ) returning id into v_sl;
  end if;

  -- 4. Additional Emergency Leave: 3 days/month (1440 mins), Unpaid by default, Monthly renewal & expiry
  update public.leave_types
  set name = 'Emergency Leave',
      code = 'EL',
      description = '3 days per month (unpaid by default, renews monthly on the 1st)',
      is_paid = false,
      tracks_balance = true,
      annual_entitlement_minutes = 1440,
      accrual_method = 'monthly',
      renewal_frequency = 'monthly',
      auto_allocate = true,
      is_primary = true,
      expires_unused = true,
      carry_forward_enabled = false,
      allow_half_day = true,
      allow_hourly = true,
      is_active = true,
      archived_at = null,
      display_order = 4
  where organization_id = v_org and (code = 'EL' or lower(trim(name)) like '%emergency leave%')
  returning id into v_el;

  if v_el is null then
    insert into public.leave_types (
      organization_id, name, code, description, color, icon, is_paid, tracks_balance,
      annual_entitlement_minutes, accrual_method, renewal_frequency, auto_allocate,
      is_primary, expires_unused, carry_forward_enabled, allow_half_day, allow_hourly,
      approval_workflow, is_active, display_order
    ) values (
      v_org, 'Emergency Leave', 'EL', '3 days per month (unpaid by default, renews monthly on the 1st)',
      '#D97706', 'alert-triangle', false, true,
      1440, 'monthly', 'monthly', true,
      true, true, false, true, true, 'manager_then_hr', true, 4
    ) returning id into v_el;
  end if;

  -- 5. Additional Unpaid Leave: Approval-based, Unpaid, does not cap balance
  update public.leave_types
  set name = 'Unpaid Leave',
      code = 'UL',
      description = 'Approval-based unpaid leave (payroll adjusted upon approval)',
      is_paid = false,
      tracks_balance = false,
      annual_entitlement_minutes = 0,
      accrual_method = 'none',
      renewal_frequency = 'manual',
      auto_allocate = false,
      is_primary = true,
      expires_unused = false,
      allow_negative_balance = true,
      allow_half_day = true,
      allow_hourly = true,
      is_active = true,
      archived_at = null,
      display_order = 5
  where organization_id = v_org and (code = 'UL' or lower(trim(name)) = 'unpaid leave')
  returning id into v_ul;

  if v_ul is null then
    insert into public.leave_types (
      organization_id, name, code, description, color, icon, is_paid, tracks_balance,
      annual_entitlement_minutes, accrual_method, renewal_frequency, auto_allocate,
      is_primary, expires_unused, allow_negative_balance, allow_half_day, allow_hourly,
      approval_workflow, is_active, display_order
    ) values (
      v_org, 'Unpaid Leave', 'UL', 'Approval-based unpaid leave (payroll adjusted upon approval)',
      '#64748B', 'clock', false, false,
      0, 'none', 'manual', false,
      true, false, true, true, true, 'manager_then_hr', true, 5
    ) returning id into v_ul;
  end if;

  -- Mark remaining special leave types as non-primary (shown in expandable Other Leave Types)
  update public.leave_types
  set is_primary = false,
      auto_allocate = false,
      renewal_frequency = 'manual'
  where organization_id = v_org
    and id not in (v_al, v_cl, v_sl, v_el, v_ul)
    and archived_at is null;

  -- Build default policy rules
  v_rules := jsonb_build_array(
    jsonb_build_object('leave_type_id', v_al, 'code', 'AL', 'minutes', 6720, 'renewal', 'yearly', 'is_paid', true),
    jsonb_build_object('leave_type_id', v_cl, 'code', 'CL', 'minutes', 4800, 'renewal', 'yearly', 'is_paid', true),
    jsonb_build_object('leave_type_id', v_sl, 'code', 'SL', 'minutes', 3840, 'renewal', 'yearly', 'is_paid', true),
    jsonb_build_object('leave_type_id', v_el, 'code', 'EL', 'minutes', 1440, 'renewal', 'monthly', 'is_paid', false)
  );

  select id into v_pol from public.leave_policies
  where organization_id = v_org and (is_default = true or lower(trim(name)) = 'prolx standard leave policy')
  limit 1;

  if v_pol is null then
    insert into public.leave_policies (
      organization_id, name, description, applicable_employment_types,
      leave_year_start_month, leave_year_start_day, proration_enabled,
      effective_date, is_active, is_default, auto_allocate_enabled, notify_on_renewal
    ) values (
      v_org,
      'PROLX Standard Leave Policy',
      'Default company policy: 14d Annual, 10d Casual, 8d Sick (yearly paid) + 3d/month Emergency (unpaid by default) + approval-based Unpaid Leave.',
      array['full_time', 'part_time', 'contract'],
      1, 1, true, date_trunc('year', current_date)::date, true, true, true, true
    ) returning id into v_pol;

    insert into public.leave_policy_versions (
      policy_id, organization_id, version_number, effective_date, rules, change_summary
    ) values (
      v_pol, v_org, 1, date_trunc('year', current_date)::date, v_rules, 'Initial PROLX default company leave policy'
    ) returning id into v_ver;
  else
    update public.leave_policies
    set is_default = true,
        is_active = true,
        auto_allocate_enabled = true,
        updated_at = now()
    where id = v_pol;

    select id into v_ver from public.leave_policy_versions
    where policy_id = v_pol order by version_number desc limit 1;
  end if;

  -- Assign default policy to all eligible active employees who lack an active policy
  insert into public.employee_leave_policies (
    organization_id, profile_id, policy_id, policy_version_id, effective_from
  )
  select
    e.organization_id,
    e.profile_id,
    v_pol,
    v_ver,
    coalesce(e.joining_date, date_trunc('year', current_date)::date)
  from public.employees e
  join public.profiles p on p.id = e.profile_id
  where e.organization_id = v_org
    and p.status = 'active'
    and p.role <> 'client'
    and e.employment_status in ('active', 'probation', 'on_leave')
    and not exists (
      select 1 from public.employee_leave_policies elp
      where elp.organization_id = e.organization_id
        and elp.profile_id = e.profile_id
        and (elp.effective_to is null or elp.effective_to >= current_date)
    );
end;
$$;

-- Safe balance cache sync without relying on a specific ON CONFLICT index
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
    insert into public.leave_balances (
      organization_id, profile_id, user_id, leave_type_id, year, available_hours, updated_at
    ) values (
      p_org, p_profile, p_profile, p_type, p_year, avail_hrs, now()
    );
  end if;

  return avail_mins;
end;
$$;

-- ============================================================================
-- 3. IDEMPOTENT LEAVE ALLOCATION & MONTHLY/WEEKLY/YEARLY RENEWAL WORKER
-- ============================================================================
create or replace function public.prolx_run_leave_allocation_and_renewal(
  p_org uuid,
  p_workspace text default 'executive',
  p_as_of date default null,
  p_dry_run boolean default false
)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_now date := coalesce(p_as_of, (now() at time zone 'Asia/Karachi')::date);
  v_yr integer := extract(year from v_now)::integer;
  v_month_key text := to_char(v_now, 'YYYY-MM');
  v_week_key text := to_char(v_now, 'IYYY-"W"IW');
  v_quarter_key text := v_yr::text || '-Q' || extract(quarter from v_now)::integer::text;
  v_pol public.leave_policies;
  v_ver_id uuid;
  v_emp record;
  v_lt record;
  v_period_key text;
  v_alloc_mins integer;
  v_existing_alloc integer;
  v_diff integer;
  v_unused integer;
  v_alloc_id uuid;
  v_processed_emps integer := 0;
  v_alloc_count integer := 0;
  v_expired_count integer := 0;
  v_skipped_count integer := 0;
  v_preview jsonb := '[]'::jsonb;
  v_job_id bigint;
  v_period_start timestamptz := date_trunc('minute', clock_timestamp());
begin
  -- Allow service-role/cron (auth.uid() is null) or authorized HR/Executive user
  if auth.uid() is not null then
    perform public.prolx_require(p_workspace, p_org);
    if p_workspace not in ('hr', 'executive') then
      raise exception 'Leave allocation worker denied' using errcode = '42501';
    end if;
  end if;

  select * into v_pol from public.leave_policies
  where organization_id = p_org and is_default = true and is_active = true and archived_at is null
  limit 1;

  if not found or not v_pol.auto_allocate_enabled then
    return jsonb_build_object(
      'ok', true,
      'skipped_reason', 'Automatic allocation is disabled or no default policy exists',
      'processed_employees', 0,
      'allocations_created', 0,
      'expired_allowances', 0
    );
  end if;

  select id into v_ver_id from public.leave_policy_versions
  where policy_id = v_pol.id order by version_number desc limit 1;

  if not p_dry_run then
    insert into public.job_runs (job_name, period_start, status, started_at)
    values ('leave-renewal', v_period_start, 'running', now())
    returning id into v_job_id;
  end if;

  -- Step A: Expire unused discretionary allowances (monthly/weekly where expires_unused = true) from closed prior periods
  for v_lt in
    select * from public.leave_types
    where organization_id = p_org
      and archived_at is null
      and is_active = true
      and tracks_balance = true
      and expires_unused = true
      and renewal_frequency in ('monthly', 'weekly')
  loop
    v_period_key := case v_lt.renewal_frequency
      when 'monthly' then v_month_key
      when 'weekly' then v_week_key
      else v_yr::text
    end;

    -- For each employee who has positive balance from earlier periods of this discretionary type
    for v_emp in
      select
        tx.profile_id,
        coalesce(sum(tx.minutes), 0)::integer as net_mins
      from public.leave_balance_transactions tx
      where tx.organization_id = p_org
        and tx.leave_type_id = v_lt.id
        and tx.leave_year = v_yr
        and tx.effective_date < case v_lt.renewal_frequency
          when 'monthly' then date_trunc('month', v_now)::date
          when 'weekly' then date_trunc('week', v_now)::date
          else v_now
        end
      group by tx.profile_id
      having coalesce(sum(tx.minutes), 0) > 0
    loop
      -- Only expire once per current period
      if not exists (
        select 1 from public.leave_balance_transactions tx2
        where tx2.organization_id = p_org
          and tx2.profile_id = v_emp.profile_id
          and tx2.leave_type_id = v_lt.id
          and tx2.transaction_type = 'expiry'
          and tx2.reason like ('%[' || v_period_key || ']%')
      ) then
        v_unused := v_emp.net_mins;
        v_expired_count := v_expired_count + 1;
        if not p_dry_run then
          insert into public.leave_balance_transactions (
            organization_id, profile_id, leave_type_id, leave_year, transaction_type,
            minutes, effective_date, actor_id, reason
          ) values (
            p_org, v_emp.profile_id, v_lt.id, v_yr, 'expiry',
            -v_unused, v_now, auth.uid(),
            format('Expired unused discretionary %s allowance [%s]', v_lt.name, v_period_key)
          );
          perform public.prolx_sync_leave_balance_cache(p_org, v_emp.profile_id, v_lt.id, v_yr);
        end if;
      end if;
    end loop;
  end loop;

  -- Step B: Allocate missing period entitlements to eligible active employees (excluding clients/pending/rejected/suspended/archived)
  for v_emp in
    select e.profile_id, e.employment_type, e.joining_date, p.full_name
    from public.employees e
    join public.profiles p on p.id = e.profile_id
    where e.organization_id = p_org
      and p.status = 'active'
      and p.role <> 'client'
      and e.employment_status in ('active', 'probation', 'on_leave')
  loop
    v_processed_emps := v_processed_emps + 1;

    -- Ensure active policy assignment
    if not p_dry_run and not exists (
      select 1 from public.employee_leave_policies elp
      where elp.organization_id = p_org and elp.profile_id = v_emp.profile_id
        and (elp.effective_to is null or elp.effective_to >= v_now)
    ) then
      insert into public.employee_leave_policies (
        organization_id, profile_id, policy_id, policy_version_id, effective_from
      ) values (
        p_org, v_emp.profile_id, v_pol.id, v_ver_id, coalesce(v_emp.joining_date, v_now)
      );
    end if;

    for v_lt in
      select * from public.leave_types
      where organization_id = p_org
        and archived_at is null
        and is_active = true
        and tracks_balance = true
        and auto_allocate = true
        and annual_entitlement_minutes > 0
      order by display_order asc
    loop
      v_period_key := case v_lt.renewal_frequency
        when 'monthly' then v_month_key
        when 'weekly' then v_week_key
        when 'quarterly' then v_quarter_key
        else v_yr::text
      end;

      if exists (
        select 1 from public.leave_allocations la
        where la.organization_id = p_org
          and la.profile_id = v_emp.profile_id
          and la.leave_type_id = v_lt.id
          and la.period_key = v_period_key
          and la.status in ('pending', 'approved')
      ) then
        v_skipped_count := v_skipped_count + 1;
        continue;
      end if;

      v_alloc_mins := v_lt.annual_entitlement_minutes;

      -- For yearly paid leave, reconcile against any legacy backfilled initial_allocation so we don't over-credit!
      if v_lt.renewal_frequency = 'yearly' then
        select coalesce(sum(tx.minutes), 0)::integer
        into v_existing_alloc
        from public.leave_balance_transactions tx
        where tx.organization_id = p_org
          and tx.profile_id = v_emp.profile_id
          and tx.leave_type_id = v_lt.id
          and tx.leave_year = v_yr
          and tx.transaction_type in ('initial_allocation', 'annual_allocation');

        v_diff := v_alloc_mins - v_existing_alloc;
        if v_diff <= 0 then
          v_skipped_count := v_skipped_count + 1;
          continue;
        end if;
        v_alloc_mins := v_diff;
      end if;

      v_alloc_count := v_alloc_count + 1;
      if p_dry_run then
        if jsonb_array_length(v_preview) < 25 then
          v_preview := v_preview || jsonb_build_object(
            'employee', v_emp.full_name,
            'leave_type', v_lt.name,
            'period', v_period_key,
            'minutes', v_alloc_mins
          );
        end if;
      else
        insert into public.leave_allocations (
          organization_id, profile_id, leave_type_id, leave_year, period_key,
          allocation_kind, allocated_minutes, effective_date, reason, status, created_by, approved_by, approved_at
        ) values (
          p_org, v_emp.profile_id, v_lt.id, v_yr, v_period_key,
          case when v_lt.renewal_frequency = 'yearly' then 'annual' else 'accrual' end,
          v_alloc_mins, v_now,
          format('Automatic %s allocation [%s]', v_lt.renewal_frequency, v_period_key),
          'approved', auth.uid(), auth.uid(), now()
        )
        on conflict (organization_id, profile_id, leave_type_id, period_key)
          where period_key is not null and status in ('pending', 'approved')
        do nothing
        returning id into v_alloc_id;

        if v_alloc_id is not null then
          insert into public.leave_balance_transactions (
            organization_id, profile_id, leave_type_id, leave_year, transaction_type,
            minutes, effective_date, allocation_id, actor_id, reason
          ) values (
            p_org, v_emp.profile_id, v_lt.id, v_yr,
            case when v_lt.renewal_frequency = 'yearly' then 'annual_allocation' else 'accrual' end,
            v_alloc_mins, v_now, v_alloc_id, auth.uid(),
            format('Automatic %s allocation [%s]', v_lt.renewal_frequency, v_period_key)
          );
          perform public.prolx_sync_leave_balance_cache(p_org, v_emp.profile_id, v_lt.id, v_yr);

          if v_pol.notify_on_renewal and v_lt.renewal_frequency in ('monthly', 'weekly') then
            insert into public.prolx_in_app_notifications (organization_id, recipient_id, title, body, category, link_path)
            values (
              p_org, v_emp.profile_id,
              v_lt.name || ' renewed',
              format('Your %s allowance (%s hours) for %s is now available.', v_lt.name, round(v_alloc_mins / 60.0, 1), v_period_key),
              'leave',
              '/dashboard/workspaces/staff?section=leave'
            );
          end if;
        end if;
      end if;
    end loop;
  end loop;

  if not p_dry_run and v_job_id is not null then
    update public.job_runs
    set status = 'succeeded',
        finished_at = now(),
        processed_count = v_alloc_count + v_expired_count
    where id = v_job_id
      and not exists (
        select 1 from public.job_runs jr2
        where jr2.job_name = 'leave-renewal'
          and jr2.period_start = v_period_start
          and jr2.status = 'succeeded'
      );
  end if;

  return jsonb_build_object(
    'ok', true,
    'dry_run', p_dry_run,
    'as_of', v_now,
    'processed_employees', v_processed_emps,
    'allocations_created', v_alloc_count,
    'expired_allowances', v_expired_count,
    'skipped', v_skipped_count,
    'preview', v_preview
  );
end;
$$;

revoke all on function public.prolx_run_leave_allocation_and_renewal(uuid, text, date, boolean) from public, anon, authenticated;
grant execute on function public.prolx_run_leave_allocation_and_renewal(uuid, text, date, boolean) to authenticated;

-- ============================================================================
-- 4. AUTO-ASSIGN POLICY & ENTITLEMENTS WHEN NEW EMPLOYEES BECOME ACTIVE
-- ============================================================================
create or replace function public.prolx_on_employee_activated()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_prof_status text;
  v_prof_role text;
begin
  if new.employment_status in ('active', 'probation') then
    select status, role into v_prof_status, v_prof_role
    from public.profiles where id = new.profile_id;

    if v_prof_status = 'active' and v_prof_role <> 'client' then
      perform public.prolx_run_leave_allocation_and_renewal(new.organization_id, 'executive', null, false);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tr_employees_auto_assign_leave_policy on public.employees;
create trigger tr_employees_auto_assign_leave_policy
  after insert or update of employment_status on public.employees
  for each row
  execute function public.prolx_on_employee_activated();

-- ============================================================================
-- 5. UPDATE prolx_leave_dashboard_data TO INCLUDE PRIMARY/RENEWAL METADATA
-- ============================================================================
create or replace function public.prolx_leave_dashboard_data(
  p_org uuid,
  p_workspace text,
  p_year integer default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  v_now date := (now() at time zone 'Asia/Karachi')::date;
  yr integer := coalesce(p_year, extract(year from v_now)::integer);
  is_hr boolean := p_workspace in ('hr', 'executive');
  is_mgr boolean := p_workspace in ('management', 'team');
  emp public.employees;
  has_policy boolean := false;
  schedule_configured boolean := false;
  active_policy jsonb;
  default_policy jsonb;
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
      and elp.effective_from <= v_now and (elp.effective_to is null or elp.effective_to >= v_now)
  ) or exists (
    select 1 from public.leave_balance_transactions tx
    where tx.organization_id = p_org and tx.profile_id = actor and tx.leave_year = yr
  ) into has_policy;

  select jsonb_build_object(
    'id', lp.id,
    'name', lp.name,
    'description', lp.description,
    'proration_enabled', lp.proration_enabled,
    'auto_allocate_enabled', lp.auto_allocate_enabled,
    'effective_from', elp.effective_from,
    'version_number', lpv.version_number
  ) into active_policy
  from public.employee_leave_policies elp
  join public.leave_policies lp on lp.id = elp.policy_id
  left join public.leave_policy_versions lpv on lpv.id = elp.policy_version_id
  where elp.organization_id = p_org and elp.profile_id = actor
    and elp.effective_from <= v_now and (elp.effective_to is null or elp.effective_to >= v_now)
  order by elp.effective_from desc limit 1;

  select jsonb_build_object(
    'id', lp.id,
    'name', lp.name,
    'description', lp.description,
    'auto_allocate_enabled', lp.auto_allocate_enabled,
    'notify_on_renewal', lp.notify_on_renewal,
    'proration_enabled', lp.proration_enabled,
    'effective_date', lp.effective_date
  ) into default_policy
  from public.leave_policies lp
  where lp.organization_id = p_org and lp.is_default = true and lp.archived_at is null
  limit 1;

  select coalesce(jsonb_agg(row_to_json(t_row) order by t_row.display_order asc, t_row.name asc), '[]'::jsonb)
  into types_json
  from (
    select
      lt.id, lt.name, lt.code, lt.description, lt.color, lt.icon, lt.is_paid,
      lt.tracks_balance, lt.annual_entitlement_minutes, lt.accrual_method,
      lt.renewal_frequency, lt.auto_allocate, lt.is_primary, lt.expires_unused, lt.display_order,
      lt.min_employment_days, lt.requires_document, lt.document_after_days,
      lt.advance_notice_days, lt.max_continuous_days, lt.allow_half_day,
      lt.allow_hourly, lt.carry_forward_enabled, lt.max_carry_forward_minutes,
      lt.expiry_months, lt.allow_negative_balance, lt.approval_workflow,
      lt.is_active, lt.archived_at
    from public.leave_types lt
    where lt.organization_id = p_org and lt.archived_at is null
  ) t_row;

  select coalesce(jsonb_agg(row_to_json(b_row) order by b_row.display_order asc, b_row.name asc), '[]'::jsonb)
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
      lt.is_primary,
      lt.renewal_frequency,
      lt.expires_unused,
      lt.display_order,
      lt.allow_half_day,
      lt.allow_hourly,
      lt.requires_document,
      case lt.renewal_frequency
        when 'monthly' then (date_trunc('month', v_now) + interval '1 month')::date
        when 'weekly' then (date_trunc('week', v_now) + interval '1 week')::date
        when 'quarterly' then (date_trunc('quarter', v_now) + interval '3 months')::date
        when 'yearly' then make_date(yr + 1, 1, 1)
        else null
      end as next_renewal_date,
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
    group by lt.id, lt.name, lt.code, lt.color, lt.icon, lt.is_paid, lt.tracks_balance, lt.is_primary, lt.renewal_frequency, lt.expires_unused, lt.display_order, lt.allow_half_day, lt.allow_hourly, lt.requires_document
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
    where h.organization_id = p_org and h.ends_on >= v_now - 30
    order by h.starts_on asc
    limit 30
  ) h_row;

  if is_hr then
    select coalesce(jsonb_agg(row_to_json(pol_row) order by pol_row.created_at desc), '[]'::jsonb)
    into policies_json
    from (
      select lp.id, lp.name, lp.description, lp.applicable_employment_types, lp.leave_year_start_month,
        lp.proration_enabled, lp.effective_date, lp.is_active, lp.is_default, lp.auto_allocate_enabled, lp.created_at,
        (select count(*)::int from public.employee_leave_policies elp where elp.policy_id = lp.id and (elp.effective_to is null or elp.effective_to >= v_now)) as assigned_count
      from public.leave_policies lp
      where lp.organization_id = p_org and lp.archived_at is null
    ) pol_row;

    select jsonb_build_object(
      'on_leave_today', (
        select count(distinct lr.profile_id)::int from public.leave_requests lr
        where lr.organization_id = p_org and lr.status = 'approved' and v_now between lr.starts_on and lr.ends_on
      ),
      'pending_requests', (
        select count(*)::int from public.leave_requests lr
        where lr.organization_id = p_org and lr.status in ('pending', 'manager_approved', 'cancellation_requested')
      ),
      'upcoming_leave', (
        select count(*)::int from public.leave_requests lr
        where lr.organization_id = p_org and lr.status = 'approved' and lr.starts_on > v_now and lr.starts_on <= v_now + 30
      ),
      'approved_this_month', (
        select count(*)::int from public.leave_requests lr
        where lr.organization_id = p_org and lr.status = 'approved'
          and date_trunc('month', lr.starts_on) = date_trunc('month', v_now)
      ),
      'missing_policy_count', (
        select count(*)::int from public.employees e
        join public.profiles p on p.id = e.profile_id
        where e.organization_id = p_org and p.status = 'active' and e.employment_status in ('active', 'probation')
          and not exists (
            select 1 from public.employee_leave_policies elp
            where elp.organization_id = e.organization_id and elp.profile_id = e.profile_id
              and (elp.effective_to is null or elp.effective_to >= v_now)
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
            and (elp.effective_to is null or elp.effective_to >= v_now)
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
  end if;

  return jsonb_build_object(
    'year', yr,
    'has_policy', has_policy,
    'schedule_configured', schedule_configured,
    'active_policy', active_policy,
    'default_policy', default_policy,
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

-- ============================================================================
-- 6. RUN INITIAL IDEMPOTENT BACKFILL FOR ELIGIBLE ACTIVE EMPLOYEES
-- ============================================================================
do $$
declare
  v_org uuid;
begin
  select id into v_org from public.organizations where slug = 'prolx' limit 1;
  if v_org is not null then
    perform public.prolx_run_leave_allocation_and_renewal(v_org, 'executive', null, false);
  end if;
end;
$$;

commit;

