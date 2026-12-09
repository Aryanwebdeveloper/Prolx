import "server-only";
import { createClient } from "../../../supabase/server";
import { createServiceClient } from "./supabase-admin";
import { isWorkspace, type Workspace, type WorkspaceGrant } from "./workspaces";

const WORKSPACE_SORT_ORDER: Record<Workspace, number> = {
  executive: 1,
  hr: 2,
  management: 3,
  team: 4,
  sales: 5,
  finance: 6,
  staff: 7,
  client: 8,
};

export type ResolvedUserAccess = {
  userId: string;
  email: string | null;
  profile: {
    id: string;
    full_name: string | null;
    email: string | null;
    role: string;
    status: string;
    avatar_url: string | null;
    employee_id: string | null;
  } | null;
  organizationId: string | null;
  organizationName: string;
  assignedOfficeId: string | null;
  assignedDepartmentId: string | null;
  isSuperAdmin: boolean;
  grants: WorkspaceGrant[];
  departmentNames: Record<string, string>;
};

/**
 * Authoritative server-side permission and workspace resolver.
 * Guarantees a single authenticated user identity with accurate multi-role workspace grants,
 * immediate revocation/expiry enforcement, and automatic synchronization of legacy base roles
 * into `workspace_roles` so PostgreSQL RLS (`prolx_can`) and UI switchers always agree.
 */
export async function resolveCurrentUserAccess(): Promise<ResolvedUserAccess | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  return resolveUserAccessById(user.id, user.email ?? null);
}

export async function resolveUserAccessById(
  userId: string,
  fallbackEmail: string | null = null
): Promise<ResolvedUserAccess> {
  const admin = createServiceClient();

  const [orgRes, profileRes, empRes, rolesRes, deptsRes, teamsRes] = await Promise.all([
    admin.from("organizations").select("id, name, slug").eq("slug", "prolx").maybeSingle(),
    admin
      .from("profiles")
      .select("id, full_name, email, role, status, avatar_url, employee_id")
      .eq("id", userId)
      .maybeSingle(),
    admin
      .from("employees")
      .select("profile_id, organization_id, department_id, office_id, employment_status")
      .eq("profile_id", userId)
      .maybeSingle(),
    admin
      .from("workspace_roles")
      .select("id, organization_id, workspace, department_id, expires_at, revoked_at, granted_at")
      .eq("profile_id", userId),
    admin
      .from("departments")
      .select("id, name, organization_id, head_id, corporate_manager_id, archived_at")
      .is("archived_at", null)
      .order("name"),
    admin
      .from("teams")
      .select("id, name, organization_id, department_id, lead_id, archived_at")
      .eq("lead_id", userId)
      .is("archived_at", null),
  ]);

  const org = orgRes.data;
  const profile = profileRes.data;
  const depts = deptsRes.data ?? [];
  const departmentNames: Record<string, string> = Object.fromEntries(depts.map((d) => [d.id, d.name]));
  const activeDeptIds = new Set(depts.map((d) => d.id));

  if (!org || !profile || profile.status !== "active") {
    return {
      userId,
      email: profile?.email ?? fallbackEmail,
      profile: profile ?? null,
      organizationId: org?.id ?? null,
      organizationName: org?.name ?? "Prolx Limited",
      assignedOfficeId: empRes.data?.office_id ?? null,
      assignedDepartmentId: empRes.data?.department_id ?? null,
      isSuperAdmin: false,
      grants: [],
      departmentNames,
    };
  }

  const orgId = org.id;
  const orgName = org.name;
  const nowMs = Date.now();
  const allRoles = (rolesRes.data ?? []).filter((r) => r.organization_id === orgId);

  // Client accounts remain strictly isolated to Client Portal
  if (profile.role === "client") {
    return {
      userId,
      email: profile.email ?? fallbackEmail,
      profile,
      organizationId: orgId,
      organizationName: orgName,
      assignedOfficeId: null,
      assignedDepartmentId: null,
      isSuperAdmin: false,
      grants: [
        {
          organization_id: orgId,
          organization_name: orgName,
          workspace: "client",
          department_id: null,
        },
      ],
      departmentNames,
    };
  }

  const grantMap = new Map<string, WorkspaceGrant>();
  const addGrant = (workspace: Workspace, departmentId: string | null = null) => {
    const normalizedDept = workspace === "team" ? departmentId : null;
    if (workspace === "team" && (!normalizedDept || !activeDeptIds.has(normalizedDept))) {
      return;
    }
    const key = `${orgId}:${workspace}:${normalizedDept ?? ""}`;
    if (!grantMap.has(key)) {
      grantMap.set(key, {
        organization_id: orgId,
        organization_name: orgName,
        workspace,
        department_id: normalizedDept,
      });
    }
  };

  // Every active internal employee retains their personal Employee / Staff workspace
  addGrant("staff", null);

  // Active non-revoked, non-expired explicit workspace_roles grants
  let hasActiveExecutiveGrant = profile.role === "admin";
  for (const r of allRoles) {
    if (r.revoked_at) continue;
    if (r.expires_at && Date.parse(r.expires_at) <= nowMs) continue;
    if (!isWorkspace(r.workspace) || r.workspace === "client") continue;
    if (r.workspace === "executive") hasActiveExecutiveGrant = true;
    addGrant(r.workspace, r.department_id);
  }

  // Super Admin base role gets core executive + operational workspaces
  if (profile.role === "admin") {
    for (const ws of ["executive", "hr", "management", "staff", "sales", "finance"] as Workspace[]) {
      addGrant(ws, null);
    }
  }

  // Legacy base role fallback ONLY when no priorworkspace_roles record exists for that workspace
  // (so an explicit revocation or expiry is always respected!)
  const hasAnyRoleRow = (ws: Workspace, deptId: string | null = null) =>
    allRoles.some(
      (r) => r.workspace === ws && (ws !== "team" || !deptId || r.department_id === deptId)
    );

  const missingDbGrantsToSync: Array<{ workspace: Workspace; department_id: string | null }> = [];

  if (profile.role === "hr_manager" && !hasAnyRoleRow("hr")) {
    addGrant("hr", null);
    missingDbGrantsToSync.push({ workspace: "hr", department_id: null });
  } else if (profile.role === "project_manager" && !hasAnyRoleRow("management")) {
    addGrant("management", null);
    missingDbGrantsToSync.push({ workspace: "management", department_id: null });
  } else if (
    profile.role === "team_lead" &&
    empRes.data?.department_id &&
    activeDeptIds.has(empRes.data.department_id) &&
    !hasAnyRoleRow("team", empRes.data.department_id)
  ) {
    addGrant("team", empRes.data.department_id);
    missingDbGrantsToSync.push({ workspace: "team", department_id: empRes.data.department_id });
  }

  // Department leadership & Corporate Manager assignments
  for (const d of depts) {
    if (d.organization_id !== orgId) continue;
    if (d.head_id === userId) {
      addGrant("team", d.id);
    }
    if (d.corporate_manager_id === userId) {
      addGrant("management", null);
      if (!hasAnyRoleRow("management")) {
        missingDbGrantsToSync.push({ workspace: "management", department_id: null });
      }
    }
  }

  for (const t of teamsRes.data ?? []) {
    if (t.organization_id === orgId && t.lead_id === userId && activeDeptIds.has(t.department_id)) {
      addGrant("team", t.department_id);
    }
  }

  // Self-heal missing workspace_roles rows in DB so PostgreSQL RLS (prolx_can) also authorizes immediately
  if (missingDbGrantsToSync.length > 0) {
    const { data: adminActor } = await admin
      .from("profiles")
      .select("id")
      .eq("role", "admin")
      .eq("status", "active")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    const granterId = adminActor?.id ?? userId;
    for (const item of missingDbGrantsToSync) {
      await admin
        .from("workspace_roles")
        .insert({
          organization_id: orgId,
          profile_id: userId,
          workspace: item.workspace,
          department_id: item.department_id,
          granted_by: granterId,
        })
        .select("id")
        .maybeSingle();
    }
  }

  const grants = Array.from(grantMap.values()).sort((a, b) => {
    const orderDiff = (WORKSPACE_SORT_ORDER[a.workspace] ?? 99) - (WORKSPACE_SORT_ORDER[b.workspace] ?? 99);
    if (orderDiff !== 0) return orderDiff;
    const deptA = a.department_id ? (departmentNames[a.department_id] ?? "") : "";
    const deptB = b.department_id ? (departmentNames[b.department_id] ?? "") : "";
    return deptA.localeCompare(deptB);
  });

  return {
    userId,
    email: profile.email ?? fallbackEmail,
    profile,
    organizationId: orgId,
    organizationName: orgName,
    assignedOfficeId: empRes.data?.office_id ?? null,
    assignedDepartmentId: empRes.data?.department_id ?? null,
    isSuperAdmin: hasActiveExecutiveGrant,
    grants,
    departmentNames,
  };
}

/**
 * Server-side permission verifier for protected Server Actions and Route Handlers.
 */
export async function verifyWorkspacePermission(
  orgId: string,
  requiredWorkspaces: Workspace[],
  departmentId: string | null = null
): Promise<{
  authorized: boolean;
  error: string | null;
  access: ResolvedUserAccess | null;
}> {
  const access = await resolveCurrentUserAccess();
  if (!access || !access.profile) {
    return { authorized: false, error: "Your session has expired. Sign in again.", access: null };
  }
  if (access.profile.status !== "active") {
    return { authorized: false, error: "Your account is not active.", access };
  }
  if (access.organizationId !== orgId) {
    return { authorized: false, error: "Organization scope mismatch.", access };
  }

  const matched = access.grants.some((g) => {
    if (!requiredWorkspaces.includes(g.workspace)) return false;
    if (g.workspace === "team" && departmentId && g.department_id !== departmentId) {
      return access.isSuperAdmin;
    }
    return true;
  });

  if (!matched) {
    return {
      authorized: false,
      error: "You do not have permission to perform this operation.",
      access,
    };
  }

  return { authorized: true, error: null, access };
}
