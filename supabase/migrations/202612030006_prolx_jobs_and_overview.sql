begin;

create table public.job_runs (
  id bigint generated always as identity primary key,
  job_name text not null check (job_name in ('attendance-sweep', 'publish-blog')),
  period_start timestamptz not null,
  status text not null check (status in ('running','succeeded','failed')),
  started_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  processed_count integer not null default 0 check (processed_count >= 0),
  error_code text
);
create unique index job_run_success on public.job_runs (job_name, period_start) where status = 'succeeded';
create index job_runs_recent on public.job_runs (started_at desc, id desc);
alter table public.job_runs enable row level security;
revoke all on public.job_runs from public, anon, authenticated;
grant select on public.job_runs to authenticated;
create policy job_runs_read on public.job_runs for select to authenticated using (public.is_admin());

alter table public.blog_posts add column scheduled_at timestamptz;
create index blog_posts_schedule_due on public.blog_posts (scheduled_at) where status = 'Scheduled';

create function public.prolx_run_job(p_job text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  run_id bigint;
  processed integer;
  cutoff timestamptz := clock_timestamp();
  period timestamptz := date_trunc('minute', cutoff);
begin
  if p_job is null or p_job not in ('attendance-sweep','publish-blog') then
    raise exception 'Unknown job' using errcode = '22023';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended(p_job, 612)) then
    return jsonb_build_object('status','locked');
  end if;
  if exists (select 1 from public.job_runs where job_name = p_job and period_start = period and status = 'succeeded') then
    return jsonb_build_object('status','already_completed');
  end if;

  insert into public.job_runs (job_name, period_start, status) values (p_job, period, 'running') returning id into run_id;
  begin
    if p_job = 'attendance-sweep' then
      -- Network silence is an exception to review. Only confirmed attendance actions close sessions.
      update public.attendance a set tracking_status = 'Offline / Unverified'
      where a.engine_version = 1 and a.check_in is not null and a.check_out is null
        and coalesce(a.last_active_time, a.check_in) <= cutoff - interval '10 minutes'
        and a.tracking_status is distinct from 'Offline / Unverified';
    else
      update public.blog_posts set status = 'Published', published_at = scheduled_at
      where status = 'Scheduled' and scheduled_at <= cutoff;
    end if;
    get diagnostics processed = row_count;
    update public.job_runs set status = 'succeeded', finished_at = clock_timestamp(), processed_count = processed where id = run_id;
    return jsonb_build_object('status','succeeded','processed',processed);
  exception when others then
    update public.job_runs set status = 'failed', finished_at = clock_timestamp(), error_code = sqlstate where id = run_id;
    return jsonb_build_object('status','failed');
  end;
end;
$$;
revoke all on function public.prolx_run_job(text) from public, anon, authenticated;
grant execute on function public.prolx_run_job(text) to service_role;

create function public.prolx_executive_metrics(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare business_day date;
begin
  perform public.prolx_require('executive', p_org);
  select (now() at time zone o.timezone)::date into business_day from public.organizations o where o.id = p_org;
  return jsonb_build_object(
    'activeEmployees', (select count(*) from public.employees e join public.profiles p on p.id = e.profile_id where e.organization_id = p_org and p.status = 'active'),
    'openProjects', (select count(*) from public.projects p where p.organization_id = p_org and p.status in ('planned','active','on_hold')),
    'overdueTasks', (select count(*) from public.tasks t join public.projects p on p.id = t.project_id where p.organization_id = p_org and p.status not in ('complete','archived') and t.status <> 'done' and t.due_date < business_day),
    'openLeads', (select count(*) from public.leads l where l.organization_id = p_org and l.stage in ('new','qualified','proposal')),
    'pendingLeave', (select count(*) from public.leave_requests r where r.organization_id = p_org and r.status = 'pending'),
    'needsAttendanceReview', (select count(*) from public.attendance a where a.check_in is not null and a.check_out is null and a.tracking_status = 'Offline / Unverified')
  );
end;
$$;
revoke all on function public.prolx_executive_metrics(uuid) from public, anon, authenticated;
grant execute on function public.prolx_executive_metrics(uuid) to authenticated;

create function public.prolx_sync_employee_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.role = 'staff' and new.status = 'active' then
    insert into public.employees (profile_id, organization_id)
      select new.id, o.id from public.organizations o where o.slug = 'prolx' on conflict (profile_id) do nothing;
  end if;
  return new;
end;
$$;
create trigger prolx_sync_employee_profile after insert or update of role, status on public.profiles
  for each row execute function public.prolx_sync_employee_profile();
revoke all on function public.prolx_sync_employee_profile() from public, anon, authenticated;

create function public.prolx_audit_profile_authority()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and (old.role,old.status) is distinct from (new.role,new.status) then
    perform public.prolx_audit((select o.id from public.organizations o where o.slug = 'prolx'), 'executive', 'authority_change', 'profile', new.id::text,
      jsonb_build_object('role_before',old.role,'role_after',new.role,'status_before',old.status,'status_after',new.status));
  end if;
  return new;
end;
$$;
create trigger prolx_audit_profile_authority after update of role, status on public.profiles
  for each row execute function public.prolx_audit_profile_authority();
revoke all on function public.prolx_audit_profile_authority() from public, anon, authenticated;

commit;
