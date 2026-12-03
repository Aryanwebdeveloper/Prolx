-- Migration 0026: Complete Operational Attendance Cleanup, Archive Backup & Fresh Start
-- Safe, transactional cleanup targeting ONLY Prolx Limited (slug = 'prolx').
-- Preserves profiles, auth users, roles, departments, offices, schedules, leave balances,
-- leave requests, holidays, projects, timesheets, letters, certificates, invoices, payroll & messages.

begin;

do $$
declare
  v_org uuid;
  v_next_gen integer;
  v_commence_date date := (now() at time zone 'Asia/Karachi')::date;
  v_commence_at timestamptz := now();
  v_archived integer := 0;
  v_del_events integer := 0;
  v_del_breaks integer := 0;
  v_del_corrections integer := 0;
  v_del_attendance integer := 0;
  v_actor uuid;
begin
  select id into v_org from public.organizations where slug = 'prolx' limit 1;
  if v_org is null then
    raise exception 'Prolx organization not found';
  end if;

  -- Lock attendance policy row and advance reset_generation
  insert into public.attendance_policies (organization_id, commencement_date, commencement_at)
  values (v_org, v_commence_date, v_commence_at)
  on conflict (organization_id) do nothing;

  select reset_generation + 1
  into v_next_gen
  from public.attendance_policies
  where organization_id = v_org
  for update;

  -- Pick an active admin actor for audit log (falls back to first active profile if run in SQL Editor)
  select id into v_actor
  from public.profiles
  where role = 'admin' and status = 'active'
  order by created_at asc
  limit 1;

  -- 1. Backup all existing operational attendance rows into restricted attendance_archive
  insert into public.attendance_archive (
    original_attendance_id,
    organization_id,
    user_id,
    business_date,
    check_in,
    check_out,
    status,
    tracking_status,
    engine_version,
    total_minutes,
    sessions,
    notes,
    reset_generation,
    archive_reason,
    archived_by,
    archived_at
  )
  select
    a.id,
    v_org,
    a.user_id,
    a.date,
    a.check_in,
    a.check_out,
    a.status,
    a.tracking_status,
    coalesce(a.engine_version, 1),
    a.total_minutes,
    a.sessions,
    a.notes,
    v_next_gen,
    'Complete attendance data cleanup & fresh start',
    v_actor,
    v_commence_at
  from public.attendance a
  where exists (
    select 1 from public.profiles p where p.id = a.user_id
  )
  on conflict (original_attendance_id, reset_generation) do nothing;

  get diagnostics v_archived = row_count;

  -- 2. Delete dependent operational records in strict foreign-key order
  delete from public.attendance_events ae
  where ae.organization_id = v_org
     or exists (select 1 from public.attendance a where a.id = ae.attendance_id);
  get diagnostics v_del_events = row_count;

  delete from public.break_sessions bs
  where exists (select 1 from public.attendance a where a.id = bs.attendance_id);
  get diagnostics v_del_breaks = row_count;

  delete from public.attendance_corrections ac
  where ac.organization_id = v_org;
  get diagnostics v_del_corrections = row_count;

  -- 3. Delete all operational attendance rows
  delete from public.attendance a
  where exists (select 1 from public.profiles p where p.id = a.user_id);
  get diagnostics v_del_attendance = row_count;

  -- 4. Update attendance_policies with new Asia/Karachi commencement timestamp & reset_generation
  update public.attendance_policies
  set commencement_date = v_commence_date,
      commencement_at = v_commence_at,
      reset_generation = v_next_gen,
      updated_by = v_actor,
      updated_at = v_commence_at
  where organization_id = v_org;

  -- 5. Record immutable audit log
  if v_actor is not null then
    insert into public.prolx_audit_logs (
      organization_id, actor_id, workspace, action, resource, resource_id, changes
    ) values (
      v_org,
      v_actor,
      'executive',
      'attendance_full_cleanup_and_fresh_start',
      'attendance',
      v_org::text,
      jsonb_build_object(
        'commencement_date', v_commence_date,
        'commencement_at', v_commence_at,
        'reset_generation', v_next_gen,
        'archived_rows', v_archived,
        'deleted_attendance', v_del_attendance,
        'deleted_events', v_del_events,
        'deleted_breaks', v_del_breaks,
        'deleted_corrections', v_del_corrections
      )
    );
  end if;

  raise notice 'Attendance cleanup complete: archived=%, deleted_attendance=%, deleted_events=%, deleted_breaks=%, deleted_corrections=%, new_generation=%, commencement_at=%',
    v_archived, v_del_attendance, v_del_events, v_del_breaks, v_del_corrections, v_next_gen, v_commence_at;
end;
$$;

commit;

