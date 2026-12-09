"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/../supabase/server";
import { createServiceClient } from "@/lib/prolx-os/supabase-admin";
import { verifyWorkspacePermission } from "@/lib/prolx-os/workspace-permissions";

export type OrgReadinessStatus =
  | "Complete"
  | "Partially Configured"
  | "Action Required"
  | "Not Configured";

export type OrgSetupCheckItem = {
  key: string;
  label: string;
  status: OrgReadinessStatus;
  summary: string;
  actionLabel?: string;
  actionSection?: string;
};

export type TeamMemberItem = {
  profile_id: string;
  full_name: string;
  avatar_url: string | null;
  designation: string | null;
  primary_department_id: string | null;
  primary_department_name: string | null;
  role_in_team: string;
  joined_at: string | null;
};

export type DepartmentTeamSummary = {
  id: string;
  name: string;
  department_id: string;
  lead_id: string | null;
  lead_name: string | null;
  member_count: number;
  members: TeamMemberItem[];
};

export type AuthoritativeDepartmentSummary = {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  is_primary: boolean;
  icon: string | null;
  accent_color: string | null;
  head_id: string | null;
  head_name: string | null;
  corporate_manager_id: string | null;
  corporate_manager_name: string | null;
  employee_count: number;
  active_projects: number;
  pending_tasks: number;
  completed_tasks: number;
  present_today: number;
  members: {
    id: string;
    full_name: string;
    avatar_url: string | null;
    designation: string | null;
    team_names: string[];
  }[];
  teams: DepartmentTeamSummary[];
};

export type AssignableEmployeeOption = {
  id: string;
  full_name: string;
  email: string | null;
  avatar_url: string | null;
  designation: string | null;
  department_id: string | null;
  department_name: string | null;
  team_ids: string[];
  team_names: string[];
};

export type OrganizationDirectoryBundle = {
  departments: AuthoritativeDepartmentSummary[];
  employees: AssignableEmployeeOption[];
  setupChecks: OrgSetupCheckItem[];
  overallStatus: OrgReadinessStatus;
  legacyConsolidationPreview: {
    legacyDepartmentId: string;
    legacyDepartmentName: string;
    suggestedPrimaryName: string;
    employeeCount: number;
    teamCount: number;
  }[];
  metrics: {
    activeDepartments: number;
    activeTeams: number;
    activeEmployees: number;
    employeesWithDepartment: number;
    employeesWithTeam: number;
    departmentsWithHead: number;
  };
};

const PRIMARY_DEPT_NAMES = new Set([
  "Software Development",
  "Design & Creative",
  "Digital Marketing & Sales",
  "HR & Corporate Operations",
]);

function suggestPrimaryDepartment(legacyName: string): string {
  const n = legacyName.toLowerCase();
  if (n.includes("sales") || n.includes("marketing") || n.includes("content")) {
    return "Digital Marketing & Sales";
  }
  if (n.includes("design") || n.includes("creative") || n.includes("ui")) {
    return "Design & Creative";
  }
  if (n.includes("dev") || n.includes("eng") || n.includes("tech") || n.includes("project")) {
    return "Software Development";
  }
  return "HR & Corporate Operations";
}

async function requireOrgManager(orgId: string, allowReadOnlyManagement = false) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Authentication required." as const, user: null };

  const allowed = allowReadOnlyManagement
    ? (["executive", "hr", "management"] as const)
    : (["executive", "hr"] as const);
  const check = await verifyWorkspacePermission(orgId, [...allowed]);
  if (!check.authorized) {
    return { error: "Insufficient permissions for organization management." as const, user: null };
  }
  return { error: null, user };
}

export async function getOrganizationDirectoryBundle(
  orgId: string
): Promise<{ data?: OrganizationDirectoryBundle; error?: string }> {
  const auth = await requireOrgManager(orgId, true);
  if (auth.error) return { error: auth.error };

  const admin = createServiceClient();
  const todayIso = new Date().toISOString().slice(0, 10);

  const [
    deptsRes,
    empsRes,
    profilesRes,
    teamsRes,
    membershipsRes,
    projsRes,
    tasksRes,
    officesRes,
    schedulesRes,
    rolesRes,
    todayAttRes,
  ] = await Promise.all([
    admin
      .from("departments")
      .select("id, name, code, description, is_primary, icon, accent_color, head_id, corporate_manager_id, archived_at")
      .eq("organization_id", orgId)
      .is("archived_at", null)
      .order("is_primary", { ascending: false })
      .order("name"),
    admin
      .from("employees")
      .select("profile_id, department_id, office_id, designation, employment_status")
      .eq("organization_id", orgId),
    admin
      .from("profiles")
      .select("id, full_name, email, avatar_url, role, status"),
    admin
      .from("teams")
      .select("id, name, department_id, lead_id, archived_at")
      .eq("organization_id", orgId)
      .is("archived_at", null)
      .order("name"),
    admin.from("team_memberships").select("team_id, profile_id, role_in_team, joined_at"),
    admin.from("projects").select("id, department_id, status").eq("organization_id", orgId),
    admin.from("tasks").select("id, project_id, status").eq("organization_id", orgId),
    admin.from("offices").select("id, name, latitude, longitude, active").eq("organization_id", orgId),
    admin.from("work_schedules").select("id, name").eq("organization_id", orgId),
    admin
      .from("workspace_roles")
      .select("id, workspace, revoked_at, expires_at")
      .eq("organization_id", orgId)
      .is("revoked_at", null),
    admin
      .from("attendance")
      .select("profile_id, check_in, check_out, status")
      .eq("organization_id", orgId)
      .eq("business_date", todayIso),
  ]);

  if (deptsRes.error) return { error: `Failed to load departments: ${deptsRes.error.message}` };
  if (empsRes.error) return { error: `Failed to load employees: ${empsRes.error.message}` };
  if (profilesRes.error) return { error: `Failed to load profiles: ${profilesRes.error.message}` };
  if (teamsRes.error) return { error: `Failed to load teams: ${teamsRes.error.message}` };
  if (membershipsRes.error) return { error: `Failed to load team memberships: ${membershipsRes.error.message}` };

  const depts = deptsRes.data ?? [];
  const deptNameById = new Map(depts.map((d) => [d.id, d.name]));
  const profiles = profilesRes.data ?? [];
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const empRows = empsRes.data ?? [];
  const empById = new Map(empRows.map((e) => [e.profile_id, e]));
  const teams = teamsRes.data ?? [];
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const orgTeamIds = new Set(teams.map((t) => t.id));
  const memberships = (membershipsRes.data ?? []).filter((m) => orgTeamIds.has(m.team_id));
  const projs = projsRes.data ?? [];
  const tasks = tasksRes.data ?? [];
  const offices = (officesRes.data ?? []).filter((o) => o.active !== false);
  const schedules = schedulesRes.data ?? [];
  const activeRoleGrants = (rolesRes.data ?? []).filter(
    (r) => !r.expires_at || Date.parse(r.expires_at) > Date.now()
  );
  const presentProfileIds = new Set(
    (todayAttRes.data ?? []).filter((a) => Boolean(a.check_in)).map((a) => a.profile_id)
  );

  // Active internal employees (single authoritative list: active profile + non-client)
  const activeInternalProfiles = profiles.filter((p) => p.status === "active" && p.role !== "client");

  const membershipsByProfile = new Map<string, string[]>();
  for (const m of memberships) {
    const arr = membershipsByProfile.get(m.profile_id) ?? [];
    arr.push(m.team_id);
    membershipsByProfile.set(m.profile_id, arr);
  }

  const employees: AssignableEmployeeOption[] = activeInternalProfiles
    .map((p) => {
      const emp = empById.get(p.id);
      const tIds = membershipsByProfile.get(p.id) ?? [];
      return {
        id: p.id,
        full_name: p.full_name || p.email || "Employee",
        email: p.email ?? null,
        avatar_url: p.avatar_url ?? null,
        designation: emp?.designation ?? null,
        department_id: emp?.department_id ?? null,
        department_name: emp?.department_id ? deptNameById.get(emp.department_id) ?? null : null,
        team_ids: tIds,
        team_names: tIds.map((tid) => teamById.get(tid)?.name).filter(Boolean) as string[],
      };
    })
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  const departments: AuthoritativeDepartmentSummary[] = depts.map((d) => {
    const deptEmployees = employees.filter((e) => e.department_id === d.id);
    const deptProjIds = new Set(projs.filter((p) => p.department_id === d.id).map((p) => p.id));
    const deptTasks = tasks.filter((t) => deptProjIds.has(t.project_id));

    const deptTeams: DepartmentTeamSummary[] = teams
      .filter((t) => t.department_id === d.id)
      .map((t) => {
        const tMems: TeamMemberItem[] = memberships
          .filter((m) => m.team_id === t.id)
          .map((m) => {
            const p = profileById.get(m.profile_id);
            const emp = empById.get(m.profile_id);
            return {
              profile_id: m.profile_id,
              full_name: p?.full_name || p?.email || "Employee",
              avatar_url: p?.avatar_url ?? null,
              designation: emp?.designation ?? null,
              primary_department_id: emp?.department_id ?? null,
              primary_department_name: emp?.department_id ? deptNameById.get(emp.department_id) ?? null : null,
              role_in_team: m.role_in_team || (t.lead_id === m.profile_id ? "lead" : "member"),
              joined_at: m.joined_at ?? null,
            };
          });
        const leadProfile = t.lead_id ? profileById.get(t.lead_id) : null;
        return {
          id: t.id,
          name: t.name,
          department_id: d.id,
          lead_id: t.lead_id ?? null,
          lead_name: leadProfile?.full_name ?? null,
          member_count: tMems.length,
          members: tMems,
        };
      });

    const headProfile = d.head_id ? profileById.get(d.head_id) : null;
    const corpProfile = d.corporate_manager_id ? profileById.get(d.corporate_manager_id) : null;

    return {
      id: d.id,
      name: d.name,
      code: d.code ?? null,
      description: d.description ?? null,
      is_primary: Boolean(d.is_primary) || PRIMARY_DEPT_NAMES.has(d.name),
      icon: d.icon ?? null,
      accent_color: d.accent_color ?? null,
      head_id: d.head_id ?? null,
      head_name: headProfile?.full_name ?? null,
      corporate_manager_id: d.corporate_manager_id ?? null,
      corporate_manager_name: corpProfile?.full_name ?? null,
      employee_count: deptEmployees.length,
      active_projects: projs.filter((p) => p.department_id === d.id && p.status === "active").length,
      pending_tasks: deptTasks.filter((t) => t.status !== "done").length,
      completed_tasks: deptTasks.filter((t) => t.status === "done").length,
      present_today: deptEmployees.filter((e) => presentProfileIds.has(e.id)).length,
      members: deptEmployees.map((e) => ({
        id: e.id,
        full_name: e.full_name,
        avatar_url: e.avatar_url,
        designation: e.designation,
        team_names: e.team_names,
      })),
      teams: deptTeams,
    };
  });

  // Honest Organization Setup Readiness Checks
  const activeEmployeesCount = employees.length;
  const employeesWithDeptCount = employees.filter((e) => Boolean(e.department_id)).length;
  const employeesWithTeamCount = employees.filter((e) => e.team_ids.length > 0).length;
  const employeesWithOfficeCount = activeInternalProfiles.filter((p) => Boolean(empById.get(p.id)?.office_id)).length;
  const deptsWithHeadCount = departments.filter((d) => Boolean(d.head_id)).length;
  const teamsWithLeadCount = teams.filter((t) => Boolean(t.lead_id)).length;
  const validCoordOfficesCount = offices.filter(
    (o) =>
      Number.isFinite(Number(o.latitude)) &&
      Number.isFinite(Number(o.longitude)) &&
      !(Number(o.latitude) === 0 && Number(o.longitude) === 0)
  ).length;

  const setupChecks: OrgSetupCheckItem[] = [
    {
      key: "departments",
      label: "Active Departments",
      status: departments.length >= 4 ? "Complete" : departments.length > 0 ? "Partially Configured" : "Not Configured",
      summary: `${departments.length} active department(s)`,
    },
    {
      key: "department_heads",
      label: "Department Head Assignments",
      status:
        departments.length === 0
          ? "Not Configured"
          : deptsWithHeadCount === departments.length
            ? "Complete"
            : deptsWithHeadCount > 0
              ? "Partially Configured"
              : "Action Required",
      summary: `${deptsWithHeadCount} / ${departments.length} departments have an assigned head`,
    },
    {
      key: "teams_and_leads",
      label: "Teams & Team Leads",
      status:
        teams.length === 0
          ? "Not Configured"
          : teamsWithLeadCount === teams.length
            ? "Complete"
            : teamsWithLeadCount > 0
              ? "Partially Configured"
              : "Action Required",
      summary: `${teams.length} teams (${teamsWithLeadCount} with assigned Team Lead)`,
    },
    {
      key: "team_members",
      label: "Team Member Assignments",
      status:
        memberships.length === 0
          ? "Action Required"
          : employeesWithTeamCount >= Math.ceil(activeEmployeesCount * 0.8)
            ? "Complete"
            : "Partially Configured",
      summary: `${employeesWithTeamCount} / ${activeEmployeesCount} active employees assigned to a team (${memberships.length} memberships)`,
    },
    {
      key: "employee_departments",
      label: "Employee Department Assignments",
      status:
        activeEmployeesCount === 0
          ? "Not Configured"
          : employeesWithDeptCount === activeEmployeesCount
            ? "Complete"
            : employeesWithDeptCount > 0
              ? "Partially Configured"
              : "Action Required",
      summary: `${employeesWithDeptCount} / ${activeEmployeesCount} active employees assigned to a department`,
      actionLabel: "Open People Management",
      actionSection: "directory",
    },
    {
      key: "office_assignments",
      label: "Employee Office Assignments",
      status:
        offices.length === 0
          ? "Not Configured"
          : employeesWithOfficeCount === activeEmployeesCount
            ? "Complete"
            : employeesWithOfficeCount > 0
              ? "Partially Configured"
              : "Action Required",
      summary: `${employeesWithOfficeCount} / ${activeEmployeesCount} active employees assigned to an office`,
    },
    {
      key: "office_coordinates",
      label: "Valid Office Coordinates",
      status:
        validCoordOfficesCount > 0 && validCoordOfficesCount === offices.length
          ? "Complete"
          : validCoordOfficesCount > 0
            ? "Partially Configured"
            : "Action Required",
      summary: `${validCoordOfficesCount} / ${offices.length} active offices have valid GPS coordinates`,
    },
    {
      key: "schedules",
      label: "Work Schedules",
      status: schedules.length > 0 ? "Complete" : "Action Required",
      summary: `${schedules.length} active schedule(s) configured`,
      actionLabel: "Manage Schedules",
      actionSection: "schedules",
    },
    {
      key: "role_grants",
      label: "Multi-Role Workspace Grants",
      status: activeRoleGrants.length > 0 ? "Complete" : "Partially Configured",
      summary: `${activeRoleGrants.length} active explicit workspace grant(s)`,
      actionLabel: "Manage Roles",
      actionSection: "directory",
    },
  ];

  const hasActionRequired = setupChecks.some((c) => c.status === "Action Required" || c.status === "Not Configured");
  const hasPartial = setupChecks.some((c) => c.status === "Partially Configured");
  const overallStatus: OrgReadinessStatus = hasActionRequired
    ? "Action Required"
    : hasPartial
      ? "Partially Configured"
      : "Complete";

  const legacyConsolidationPreview = departments
    .filter((d) => !PRIMARY_DEPT_NAMES.has(d.name))
    .map((d) => ({
      legacyDepartmentId: d.id,
      legacyDepartmentName: d.name,
      suggestedPrimaryName: suggestPrimaryDepartment(d.name),
      employeeCount: d.employee_count,
      teamCount: d.teams.length,
    }));

  return {
    data: {
      departments,
      employees,
      setupChecks,
      overallStatus,
      legacyConsolidationPreview,
      metrics: {
        activeDepartments: departments.length,
        activeTeams: teams.length,
        activeEmployees: activeEmployeesCount,
        employeesWithDepartment: employeesWithDeptCount,
        employeesWithTeam: employeesWithTeamCount,
        departmentsWithHead: deptsWithHeadCount,
      },
    },
  };
}

export async function assignEmployeesToTeamAction(params: {
  orgId: string;
  workspace: string;
  teamId: string;
  profileIds: string[];
  roleInTeam?: "member" | "lead";
  effectiveDate?: string | null;
  allowCrossDepartment?: boolean;
}) {
  const auth = await requireOrgManager(params.orgId, false);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };
  if (!params.teamId || params.profileIds.length === 0) {
    return { error: "Select a team and at least one employee." };
  }

  const admin = createServiceClient();
  const { data: team, error: teamErr } = await admin
    .from("teams")
    .select("id, name, department_id, organization_id")
    .eq("id", params.teamId)
    .eq("organization_id", params.orgId)
    .is("archived_at", null)
    .maybeSingle();

  if (teamErr || !team) {
    return { error: "Selected team was not found or is archived." };
  }

  const { data: empRows, error: empErr } = await admin
    .from("employees")
    .select("profile_id, department_id")
    .eq("organization_id", params.orgId)
    .in("profile_id", params.profileIds);

  if (empErr) return { error: empErr.message };
  const empMap = new Map((empRows ?? []).map((e) => [e.profile_id, e]));

  // Validate cross-department authorization
  const crossDeptIds = params.profileIds.filter((pid) => {
    const emp = empMap.get(pid);
    return emp?.department_id && team.department_id && emp.department_id !== team.department_id;
  });
  if (crossDeptIds.length > 0 && !params.allowCrossDepartment) {
    return {
      error: `${crossDeptIds.length} selected employee(s) belong to a different primary department. Enable cross-department authorization to proceed.`,
    };
  }

  const roleInTeam = params.roleInTeam ?? "member";
  const joinedAt = params.effectiveDate
    ? new Date(`${params.effectiveDate}T00:00:00Z`).toISOString()
    : new Date().toISOString();

  let assignedCount = 0;
  for (const pid of params.profileIds) {
    // Ensure employee has primary department if currently unassigned
    const emp = empMap.get(pid);
    if (!emp?.department_id && team.department_id) {
      await admin.from("employees").upsert({
        profile_id: pid,
        organization_id: params.orgId,
        department_id: team.department_id,
        updated_at: new Date().toISOString(),
      });
    }

    const { error: upsertErr } = await admin.from("team_memberships").upsert(
      {
        team_id: team.id,
        profile_id: pid,
        role_in_team: roleInTeam,
        joined_at: joinedAt,
      },
      { onConflict: "team_id,profile_id" }
    );
    if (upsertErr) return { error: `Failed to assign employee to team: ${upsertErr.message}` };
    assignedCount++;
  }

  // If assigned as lead, also update teams.lead_id and ensure department-scoped 'team' workspace grant
  if (roleInTeam === "lead" && params.profileIds.length === 1) {
    const leadId = params.profileIds[0];
    await admin.from("teams").update({ lead_id: leadId }).eq("id", team.id);
    if (team.department_id) {
      const { data: existingGrant } = await admin
        .from("workspace_roles")
        .select("id")
        .eq("profile_id", leadId)
        .eq("organization_id", params.orgId)
        .eq("workspace", "team")
        .eq("department_id", team.department_id)
        .is("revoked_at", null)
        .maybeSingle();
      if (!existingGrant) {
        await admin.from("workspace_roles").insert({
          profile_id: leadId,
          organization_id: params.orgId,
          workspace: "team",
          department_id: team.department_id,
          granted_by: auth.user.id,
        });
      }
    }
  }

  await admin.from("prolx_audit_logs").insert({
    organization_id: params.orgId,
    actor_id: auth.user.id,
    workspace: params.workspace,
    action: "team_members_assigned",
    resource: "teams",
    resource_id: team.id,
    changes: {
      team_name: team.name,
      profile_ids: params.profileIds,
      role_in_team: roleInTeam,
      cross_department: crossDeptIds.length > 0,
    },
  });

  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/workspaces");
  return { success: `Assigned ${assignedCount} employee(s) to ${team.name}.` };
}

export async function removeEmployeeFromTeamAction(params: {
  orgId: string;
  workspace: string;
  teamId: string;
  profileId: string;
}) {
  const auth = await requireOrgManager(params.orgId, false);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  const admin = createServiceClient();
  const { error } = await admin
    .from("team_memberships")
    .delete()
    .eq("team_id", params.teamId)
    .eq("profile_id", params.profileId);

  if (error) return { error: error.message };

  // Clear teams.lead_id if this member was the lead
  await admin
    .from("teams")
    .update({ lead_id: null })
    .eq("id", params.teamId)
    .eq("lead_id", params.profileId);

  await admin.from("prolx_audit_logs").insert({
    organization_id: params.orgId,
    actor_id: auth.user.id,
    workspace: params.workspace,
    action: "team_member_removed",
    resource: "teams",
    resource_id: params.teamId,
    changes: { profile_id: params.profileId },
  });

  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/workspaces");
  return { success: "Employee removed from team." };
}

export async function transferEmployeeTeamAction(params: {
  orgId: string;
  workspace: string;
  profileId: string;
  fromTeamId: string;
  toTeamId: string;
  allowCrossDepartment?: boolean;
}) {
  const auth = await requireOrgManager(params.orgId, false);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };
  if (params.fromTeamId === params.toTeamId) {
    return { error: "Select a different destination team." };
  }

  const assignRes = await assignEmployeesToTeamAction({
    orgId: params.orgId,
    workspace: params.workspace,
    teamId: params.toTeamId,
    profileIds: [params.profileId],
    roleInTeam: "member",
    allowCrossDepartment: params.allowCrossDepartment,
  });
  if (assignRes.error) return assignRes;

  const removeRes = await removeEmployeeFromTeamAction({
    orgId: params.orgId,
    workspace: params.workspace,
    teamId: params.fromTeamId,
    profileId: params.profileId,
  });
  if (removeRes.error) return removeRes;

  return { success: "Employee transferred to the new team." };
}

export async function updateTeamLeadAction(params: {
  orgId: string;
  workspace: string;
  teamId: string;
  leadId: string | null;
}) {
  const auth = await requireOrgManager(params.orgId, false);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  const admin = createServiceClient();
  const { data: team, error: tErr } = await admin
    .from("teams")
    .select("id, name, department_id")
    .eq("id", params.teamId)
    .eq("organization_id", params.orgId)
    .maybeSingle();
  if (tErr || !team) return { error: "Team not found." };

  const { error: updErr } = await admin
    .from("teams")
    .update({ lead_id: params.leadId })
    .eq("id", team.id);
  if (updErr) return { error: updErr.message };

  if (params.leadId) {
    // Ensure lead is also a team member (composite PK: team_id, profile_id)
    await admin.from("team_memberships").upsert(
      {
        team_id: team.id,
        profile_id: params.leadId,
        role_in_team: "lead",
      },
      { onConflict: "team_id,profile_id" }
    );

    // Ensure scoped 'team' workspace grant (never grants executive/Super Admin)
    if (team.department_id) {
      const { data: existingGrant } = await admin
        .from("workspace_roles")
        .select("id")
        .eq("profile_id", params.leadId)
        .eq("organization_id", params.orgId)
        .eq("workspace", "team")
        .eq("department_id", team.department_id)
        .is("revoked_at", null)
        .maybeSingle();
      if (!existingGrant) {
        await admin.from("workspace_roles").insert({
          profile_id: params.leadId,
          organization_id: params.orgId,
          workspace: "team",
          department_id: team.department_id,
          granted_by: auth.user.id,
        });
      }
    }
  }

  await admin.from("prolx_audit_logs").insert({
    organization_id: params.orgId,
    actor_id: auth.user.id,
    workspace: params.workspace,
    action: "team_lead_updated",
    resource: "teams",
    resource_id: team.id,
    changes: { team_name: team.name, lead_id: params.leadId },
  });

  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/workspaces");
  return { success: params.leadId ? `Team Lead updated for ${team.name}.` : `Team Lead cleared for ${team.name}.` };
}
