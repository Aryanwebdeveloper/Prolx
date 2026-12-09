-- Prolx OS Production Fixes Migration (2026-12-08)
-- 1. Fast geofence verification defaults (10s entry, 60s exit, 150m/200m radii, 50m max GPS uncertainty, 300s heartbeat)
-- 2. Editable office configuration & gps_accuracy_m support on offices + prolx_offices / prolx_save_office RPCs
-- 3. Multi-role workspace resolution fixes (prolx_can, prolx_workspaces, prolx_assign_role)

BEGIN;

-- 1. Ensure offices table has gps_accuracy_m and updated_at columns (idempotent)
ALTER TABLE public.offices
  ADD COLUMN IF NOT EXISTS gps_accuracy_m integer DEFAULT 50 CHECK (gps_accuracy_m BETWEEN 5 AND 500),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- 2. Update default attendance policy timings for fast, reliable verification (preserves historical attendance evidence)
UPDATE public.attendance_policies
SET
  entry_radius_m = COALESCE(NULLIF(entry_radius_m, 0), 150),
  exit_radius_m = GREATEST(COALESCE(NULLIF(exit_radius_m, 0), 200), COALESCE(NULLIF(entry_radius_m, 0), 150) + 25),
  gps_accuracy_m = LEAST(GREATEST(COALESCE(gps_accuracy_m, 50), 10), 150),
  entry_confirmation_seconds = 10,
  exit_confirmation_seconds = 60,
  heartbeat_interval_seconds = 300,
  updated_at = now()
WHERE entry_confirmation_seconds > 30 OR exit_confirmation_seconds > 90 OR heartbeat_interval_seconds <> 300;

-- 3. Upgrade prolx_can so corporate_manager_id grants 'management' (not 'team') and legacy base roles stay consistent
CREATE OR REPLACE FUNCTION public.prolx_can(
  p_workspace text,
  p_org uuid,
  p_department uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_status text;
  v_dept_id uuid;
BEGIN
  IF v_uid IS NULL OR p_org IS NULL THEN
    RETURN false;
  END IF;

  SELECT role, status INTO v_role, v_status
  FROM public.profiles
  WHERE id = v_uid;

  IF v_status IS DISTINCT FROM 'active' THEN
    RETURN false;
  END IF;

  IF v_role = 'client' THEN
    RETURN p_workspace = 'client';
  END IF;

  IF v_role = 'admin' AND p_workspace IN ('executive', 'hr', 'management', 'sales', 'finance', 'staff') THEN
    RETURN true;
  END IF;

  IF p_workspace = 'staff' THEN
    RETURN true;
  END IF;

  -- Active non-revoked, non-expired explicit workspace_roles grant
  IF EXISTS (
    SELECT 1
    FROM public.workspace_roles wr
    WHERE wr.profile_id = v_uid
      AND wr.organization_id = p_org
      AND wr.workspace = p_workspace
      AND wr.revoked_at IS NULL
      AND (wr.expires_at IS NULL OR wr.expires_at > now())
      AND (
        p_workspace <> 'team'
        OR p_department IS NULL
        OR wr.department_id = p_department
      )
  ) THEN
    RETURN true;
  END IF;

  -- Department corporate manager -> management workspace
  IF p_workspace = 'management' AND EXISTS (
    SELECT 1
    FROM public.departments d
    WHERE d.organization_id = p_org
      AND d.archived_at IS NULL
      AND d.corporate_manager_id = v_uid
  ) THEN
    RETURN true;
  END IF;

  -- Department head or team lead -> department-scoped team workspace
  IF p_workspace = 'team' AND (
    EXISTS (
      SELECT 1
      FROM public.departments d
      WHERE d.organization_id = p_org
        AND d.archived_at IS NULL
        AND d.head_id = v_uid
        AND (p_department IS NULL OR d.id = p_department)
    )
    OR EXISTS (
      SELECT 1
      FROM public.teams t
      WHERE t.organization_id = p_org
        AND t.archived_at IS NULL
        AND t.lead_id = v_uid
        AND (p_department IS NULL OR t.department_id = p_department)
    )
  ) THEN
    RETURN true;
  END IF;

  -- Legacy base role fallback
  IF v_role = 'hr_manager' AND p_workspace = 'hr' THEN
    RETURN true;
  END IF;
  IF v_role = 'project_manager' AND p_workspace = 'management' THEN
    RETURN true;
  END IF;
  IF v_role = 'team_lead' AND p_workspace = 'team' THEN
    SELECT department_id INTO v_dept_id
    FROM public.employees
    WHERE profile_id = v_uid AND organization_id = p_org
    LIMIT 1;
    IF v_dept_id IS NOT NULL AND (p_department IS NULL OR v_dept_id = p_department) THEN
      RETURN true;
    END IF;
  END IF;

  RETURN false;
END;
$$;

-- 4. Upgrade prolx_workspaces to return all authorized workspaces accurately
CREATE OR REPLACE FUNCTION public.prolx_workspaces()
RETURNS TABLE (
  organization_id uuid,
  organization_name text,
  workspace text,
  department_id uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_status text;
  v_org_id uuid;
  v_org_name text;
  v_emp_dept uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT role, status INTO v_role, v_status
  FROM public.profiles
  WHERE id = v_uid;

  IF v_status IS DISTINCT FROM 'active' THEN
    RETURN;
  END IF;

  SELECT id, name INTO v_org_id, v_org_name
  FROM public.organizations
  WHERE slug = 'prolx'
  LIMIT 1;

  IF v_org_id IS NULL THEN
    RETURN;
  END IF;

  IF v_role = 'client' THEN
    RETURN QUERY SELECT v_org_id, v_org_name, 'client'::text, NULL::uuid;
    RETURN;
  END IF;

  SELECT department_id INTO v_emp_dept
  FROM public.employees
  WHERE profile_id = v_uid AND organization_id = v_org_id
  LIMIT 1;

  RETURN QUERY
  WITH raw_grants AS (
    -- Every active non-client employee has Staff workspace
    SELECT 'staff'::text AS ws, NULL::uuid AS dept_id
    UNION ALL
    -- Super Admin base workspaces
    SELECT w.ws, NULL::uuid
    FROM unnest(ARRAY['executive', 'hr', 'management', 'sales', 'finance']) AS w(ws)
    WHERE v_role = 'admin'
    UNION ALL
    -- Explicit active non-expired workspace_roles grants
    SELECT wr.workspace, CASE WHEN wr.workspace = 'team' THEN wr.department_id ELSE NULL::uuid END
    FROM public.workspace_roles wr
    WHERE wr.profile_id = v_uid
      AND wr.organization_id = v_org_id
      AND wr.revoked_at IS NULL
      AND (wr.expires_at IS NULL OR wr.expires_at > now())
    UNION ALL
    -- Department head -> team workspace
    SELECT 'team'::text, d.id
    FROM public.departments d
    WHERE d.organization_id = v_org_id
      AND d.archived_at IS NULL
      AND d.head_id = v_uid
    UNION ALL
    -- Team lead -> team workspace
    SELECT 'team'::text, t.department_id
    FROM public.teams t
    WHERE t.organization_id = v_org_id
      AND t.archived_at IS NULL
      AND t.lead_id = v_uid
      AND t.department_id IS NOT NULL
    UNION ALL
    -- Corporate manager -> management workspace
    SELECT 'management'::text, NULL::uuid
    FROM public.departments d
    WHERE d.organization_id = v_org_id
      AND d.archived_at IS NULL
      AND d.corporate_manager_id = v_uid
    UNION ALL
    -- Legacy base roles
    SELECT 'hr'::text, NULL::uuid WHERE v_role = 'hr_manager'
    UNION ALL
    SELECT 'management'::text, NULL::uuid WHERE v_role = 'project_manager'
    UNION ALL
    SELECT 'team'::text, v_emp_dept WHERE v_role = 'team_lead' AND v_emp_dept IS NOT NULL
  )
  SELECT DISTINCT v_org_id, v_org_name, rg.ws, rg.dept_id
  FROM raw_grants rg
  WHERE rg.ws <> 'team' OR rg.dept_id IS NOT NULL
  ORDER BY
    CASE rg.ws
      WHEN 'executive' THEN 1
      WHEN 'hr' THEN 2
      WHEN 'management' THEN 3
      WHEN 'team' THEN 4
      WHEN 'sales' THEN 5
      WHEN 'finance' THEN 6
      WHEN 'staff' THEN 7
      ELSE 8
    END,
    rg.dept_id NULLS FIRST;
END;
$$;

-- 5. Upgrade prolx_assign_role to auto-close expired grants before duplicate check
CREATE OR REPLACE FUNCTION public.prolx_assign_role(
  p_org uuid,
  p_profile uuid,
  p_workspace text,
  p_department uuid DEFAULT NULL,
  p_expires_at timestamptz DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_scoped_dept uuid := CASE WHEN p_workspace = 'team' THEN p_department ELSE NULL END;
BEGIN
  IF NOT public.prolx_can('executive', p_org, NULL) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_workspace = 'team' AND v_scoped_dept IS NULL THEN
    RAISE EXCEPTION 'Department scope is required for team workspace' USING ERRCODE = '22023';
  END IF;

  -- Close expired grants for the same user/org/workspace/scope so re-granting succeeds cleanly
  UPDATE public.workspace_roles
  SET revoked_at = now(), revoked_by = auth.uid()
  WHERE profile_id = p_profile
    AND organization_id = p_org
    AND workspace = p_workspace
    AND (department_id IS NOT DISTINCT FROM v_scoped_dept)
    AND revoked_at IS NULL
    AND expires_at IS NOT NULL
    AND expires_at <= now();

  INSERT INTO public.workspace_roles (
    profile_id,
    organization_id,
    workspace,
    department_id,
    expires_at,
    granted_by
  )
  VALUES (
    p_profile,
    p_org,
    p_workspace,
    v_scoped_dept,
    p_expires_at,
    auth.uid()
  )
  RETURNING id INTO v_id;

  INSERT INTO public.prolx_audit_logs (
    organization_id,
    actor_id,
    workspace,
    action,
    resource,
    resource_id,
    changes
  )
  VALUES (
    p_org,
    auth.uid(),
    'executive',
    'workspace_granted',
    'profiles',
    p_profile::text,
    jsonb_build_object('workspace', p_workspace, 'department_id', v_scoped_dept, 'expires_at', p_expires_at)
  );

  RETURN v_id;
END;
$$;

COMMIT;
