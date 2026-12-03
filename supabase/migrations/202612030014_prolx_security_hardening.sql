begin;

-- Harden cross-department & org-scope checks in operations & performance RPCs

create or replace function public.prolx_save_risk(
  p_org uuid, p_workspace text, p_department uuid, p_project uuid, p_title text, p_severity text, p_mitigation text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive', 'management', 'team') then
    raise exception 'Risk creation denied' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.projects pr
    where pr.id = p_project and pr.organization_id = p_org
      and (p_workspace <> 'team' or pr.department_id = p_department)
  ) then
    raise exception 'Project is outside your authorized scope' using errcode = '42501';
  end if;
  insert into public.project_risks (organization_id, project_id, title, severity, mitigation, owner_id)
  values (p_org, p_project, trim(p_title), coalesce(p_severity, 'medium'), p_mitigation, auth.uid())
  returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'project_risk', result_id::text, jsonb_build_object('severity', p_severity));
  return result_id;
end;
$$;

create or replace function public.prolx_save_performance_review(
  p_org uuid, p_workspace text, p_department uuid, p_profile uuid, p_period text,
  p_delivery numeric, p_quality numeric, p_deadline numeric, p_collab numeric, p_attendance numeric, p_feedback text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require(p_workspace, p_org, p_department);
  if p_workspace not in ('executive', 'hr', 'management', 'team') then
    raise exception 'Performance review denied' using errcode = '42501';
  end if;
  if p_profile = auth.uid() then
    raise exception 'Cannot evaluate yourself' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.employees e
    where e.profile_id = p_profile and e.organization_id = p_org
      and (p_workspace <> 'team' or e.department_id = p_department)
  ) then
    raise exception 'Employee is outside your authorized department scope' using errcode = '42501';
  end if;
  insert into public.performance_reviews (organization_id, profile_id, reviewer_id, period_label, task_delivery_score, quality_score, deadline_score, collaboration_score, attendance_score, feedback, status)
  values (p_org, p_profile, auth.uid(), trim(p_period), p_delivery, p_quality, p_deadline, p_collab, p_attendance, p_feedback, 'shared')
  returning id into result_id;
  perform public.prolx_audit(p_org, p_workspace, 'create', 'performance_review', result_id::text, jsonb_build_object('profile_id', p_profile, 'period', trim(p_period)));
  return result_id;
end;
$$;

create or replace function public.prolx_save_timesheet(
  p_org uuid, p_project uuid, p_date date, p_hours numeric, p_billable boolean, p_desc text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid;
begin
  perform public.prolx_require('staff', p_org);
  if not exists (select 1 from public.projects pr where pr.id = p_project and pr.organization_id = p_org) then
    raise exception 'Project not found in organization' using errcode = '42501';
  end if;
  insert into public.timesheets (organization_id, profile_id, project_id, work_date, hours, billable, description)
  values (p_org, auth.uid(), p_project, p_date, p_hours, coalesce(p_billable, true), trim(p_desc))
  returning id into result_id;
  perform public.prolx_audit(p_org, 'staff', 'create', 'timesheet', result_id::text, jsonb_build_object('hours', p_hours));
  return result_id;
end;
$$;

commit;

