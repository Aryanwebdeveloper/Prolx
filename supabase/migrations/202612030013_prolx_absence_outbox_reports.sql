begin;

-- 1. Notification Outbox (reliable delivery, deduplication, retry tracking)
create table if not exists public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations,
  recipient_email text not null,
  channel text not null default 'email' check (channel in ('email', 'push')),
  event_key text not null,
  subject text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (organization_id, event_key, recipient_email)
);
alter table public.notification_outbox enable row level security;
revoke all on public.notification_outbox from public, anon, authenticated;

-- 2. Extend job_runs to support absence-check
alter table public.job_runs drop constraint if exists job_runs_job_name_check;
alter table public.job_runs add constraint job_runs_job_name_check
  check (job_name in ('attendance-sweep', 'publish-blog', 'absence-check'));

create or replace function public.prolx_run_job(p_job text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  run_id bigint;
  processed integer := 0;
  cutoff timestamptz := clock_timestamp();
  period timestamptz := date_trunc('minute', cutoff);
  yesterday date := ((cutoff at time zone 'Asia/Karachi')::date - 1);
  iso_day integer := extract(isodow from ((cutoff at time zone 'Asia/Karachi')::date - 1))::integer;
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
      where a.engine_version = 1 and a.check_in is not null and a.check_out is null
        and coalesce(a.last_active_time, a.check_in) <= cutoff - interval '10 minutes'
        and a.tracking_status is distinct from 'Offline / Unverified';
      get diagnostics processed = row_count;
    elsif p_job = 'publish-blog' then
      update public.blog_posts set status = 'Published', published_at = scheduled_at
      where status = 'Scheduled' and scheduled_at <= cutoff;
      get diagnostics processed = row_count;
    elsif p_job = 'absence-check' then
      -- Idempotent absence processing for yesterday in Asia/Karachi:
      -- Only active employees scheduled to work, not on holiday, not on approved leave, and with no attendance or pending correction.
      insert into public.attendance (user_id, date, status, engine_version, tracking_status, notes)
      select e.profile_id, yesterday, 'absent', 2, 'Confirmed Absent', 'Automated schedule reconciliation'
      from public.employees e
      join public.profiles p on p.id = e.profile_id
      where p.status = 'active'
        and e.employment_status in ('active', 'probation')
        and (
          exists (select 1 from public.work_schedules ws where ws.organization_id = e.organization_id and ws.is_default = true and iso_day = any(ws.working_days))
          or (not exists (select 1 from public.work_schedules ws where ws.organization_id = e.organization_id and ws.is_default = true) and iso_day between 1 and 5)
        )
        and not exists (
          select 1 from public.holidays h
          where h.organization_id = e.organization_id and yesterday between h.starts_on and h.ends_on
            and (h.office_id is null or h.office_id = e.office_id)
            and (h.department_id is null or h.department_id = e.department_id)
        )
        and not exists (
          select 1 from public.leave_requests lr
          where lr.organization_id = e.organization_id and lr.profile_id = e.profile_id
            and lr.status = 'approved' and yesterday between lr.starts_on and lr.ends_on
        )
        and not exists (
          select 1 from public.attendance a where a.user_id = e.profile_id and a.date = yesterday
        )
        and not exists (
          select 1 from public.attendance_corrections ac
          where ac.profile_id = e.profile_id and ac.business_date = yesterday and ac.status = 'pending'
        )
      on conflict (user_id, date) do nothing;
      get diagnostics processed = row_count;
    end if;

    update public.job_runs set status = 'succeeded', finished_at = clock_timestamp(), processed_count = processed where id = run_id;
    return jsonb_build_object('status', 'succeeded', 'processed', processed);
  exception when others then
    update public.job_runs set status = 'failed', finished_at = clock_timestamp(), error_code = sqlstate where id = run_id;
    return jsonb_build_object('status', 'failed');
  end;
end;
$$;
revoke all on function public.prolx_run_job(text) from public, anon, authenticated;
grant execute on function public.prolx_run_job(text) to service_role;

-- 3. Monthly Attendance Report RPC (mutually consistent categories)
create function public.prolx_attendance_monthly_report(p_org uuid, p_workspace text, p_year integer, p_month integer)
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
begin
  perform public.prolx_require(p_workspace, p_org);
  return query
    select
      e.profile_id,
      coalesce(p.full_name, p.email, 'Employee') as employee,
      count(a.id) filter (where a.status in ('present', 'half_day')) as present_days,
      count(a.id) filter (where a.status = 'late') as late_days,
      count(a.id) filter (where a.status = 'absent') as absent_days,
      coalesce((
        select sum(lr.hours) from public.leave_requests lr
        where lr.organization_id = p_org and lr.profile_id = e.profile_id
          and lr.status = 'approved' and lr.starts_on <= month_end and lr.ends_on >= month_start
      ), 0)::numeric as approved_leave_hours,
      coalesce(sum(a.total_minutes), 0)::bigint as recorded_minutes
    from public.employees e
    join public.profiles p on p.id = e.profile_id
    left join public.attendance a on a.user_id = e.profile_id and a.date between month_start and month_end
    where e.organization_id = p_org
      and (p_workspace in ('executive', 'hr', 'management') or e.profile_id = auth.uid())
    group by e.profile_id, p.full_name, p.email
    order by employee;
end;
$$;
revoke all on function public.prolx_attendance_monthly_report(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.prolx_attendance_monthly_report(uuid, text, integer, integer) to authenticated;

commit;

