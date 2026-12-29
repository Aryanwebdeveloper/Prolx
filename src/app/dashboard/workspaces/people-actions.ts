"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/../supabase/server";
import { createServiceClient } from "@/lib/prolx-os/supabase-admin";
import { verifyWorkspacePermission } from "@/lib/prolx-os/workspace-permissions";
import {retireAvatar} from "@/lib/retire-avatar";
import { uploadImage } from "@/app/image-actions";
import { workspaceTitles, type Workspace } from "@/lib/prolx-os/workspaces";

export type PeopleDirectoryRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string;
  status: string;
  employee_code: string | null;
  department_id: string | null;
  department_name: string | null;
  designation: string | null;
  avatar_url: string | null;
  joining_date: string | null;
  manager_id: string | null;
  manager_name: string | null;
  employment_type: string;
  employment_status: string;
  work_arrangement: string;
  office_id: string | null;
  phone: string | null;
  public_status: string;
  public_visible: boolean;
  is_leadership: boolean;
  feature_on_homepage: boolean;
  workspaces: string[];
  team_names: string[];
  total_count: number;
};

export type PeopleStats = {
  activeEmployees: number;
  pendingApprovals: number;
  invitedAccounts: number;
  suspendedAccounts: number;
  formerEmployees: number;
  clientsCount: number;
  unassignedDepartmentCount: number;
  missingEmployeeIdCount: number;
  publicPublishedCount: number;
  publicPendingCount: number;
};

async function requirePeopleAdmin(orgId: string, _workspace: string, requireExecutive = false) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Your session has expired. Sign in again." as const, supabase, user: null };

  const allowedWorkspaces: Workspace[] = requireExecutive ? ["executive"] : ["executive", "hr"];
  const verification = await verifyWorkspacePermission(orgId, allowedWorkspaces);
  if (!verification.authorized) {
    const errMsg: string = requireExecutive
      ? "Only Super Admin / Executive administrators can manage workspace role grants."
      : "Workspace authorization denied.";
    return {
      error: errMsg,
      supabase,
      user: null,
    };
  }

  return { error: null, supabase, user };
}

async function closeExpiredWorkspaceGrants(
  admin: ReturnType<typeof createServiceClient>,
  orgId: string,
  profileId: string,
  workspace: Workspace,
  departmentId: string | null,
  actorId: string
) {
  const nowIso = new Date().toISOString();
  let query = admin
    .from("workspace_roles")
    .update({ revoked_at: nowIso, revoked_by: actorId })
    .eq("profile_id", profileId)
    .eq("organization_id", orgId)
    .eq("workspace", workspace)
    .is("revoked_at", null)
    .not("expires_at", "is", null)
    .lte("expires_at", nowIso);

  if (workspace === "team" && departmentId) {
    query = query.eq("department_id", departmentId);
  } else {
    query = query.is("department_id", null);
  }
  await query;
}

async function notifyWorkspacePermissionChange(
  admin: ReturnType<typeof createServiceClient>,
  orgId: string,
  profileId: string,
  title: string,
  body: string
) {
  try {
    await admin.from("prolx_in_app_notifications").insert({
      organization_id: orgId,
      profile_id: profileId,
      title,
      body,
      category: "workspace_access",
      is_read: false,
    });
  } catch {
    // Non-blocking notification insert
  }
}

async function ensureActiveWorkspaceRole(
  admin: ReturnType<typeof createServiceClient>,
  params: {
    orgId: string;
    profileId: string;
    workspace: Workspace;
    departmentId: string | null;
    grantedBy: string;
  }
) {
  const scopedDeptId = params.workspace === "team" ? params.departmentId : null;
  if (params.workspace === "team" && !scopedDeptId) return;

  await closeExpiredWorkspaceGrants(admin, params.orgId, params.profileId, params.workspace, scopedDeptId, params.grantedBy);

  let dupQuery = admin
    .from("workspace_roles")
    .select("id")
    .eq("profile_id", params.profileId)
    .eq("organization_id", params.orgId)
    .eq("workspace", params.workspace)
    .is("revoked_at", null);

  if (scopedDeptId) dupQuery = dupQuery.eq("department_id", scopedDeptId);
  else dupQuery = dupQuery.is("department_id", null);

  const { data: existing } = await dupQuery.maybeSingle();
  if (existing) return;

  await admin.from("workspace_roles").insert({
    profile_id: params.profileId,
    organization_id: params.orgId,
    workspace: params.workspace,
    department_id: scopedDeptId,
    granted_by: params.grantedBy,
  });
}

async function logPeopleAudit(
  orgId: string,
  actorId: string,
  workspace: string,
  action: string,
  resource: string,
  resourceId: string,
  changes: Record<string, unknown> = {}
) {
  const admin = createServiceClient();
  await admin.from("prolx_audit_logs").insert({
    organization_id: orgId,
    actor_id: actorId,
    workspace,
    action,
    resource,
    resource_id: resourceId,
    changes,
  });
}

async function generateNextEmployeeCode(admin: ReturnType<typeof createServiceClient>): Promise<string> {
  const { data } = await admin
    .from("profiles")
    .select("employee_id")
    .not("employee_id", "is", null);

  let maxNum = 1000;
  for (const row of data ?? []) {
    const m = String(row.employee_id || "").match(/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `PRX-${String(maxNum + 1).padStart(4, "0")}`;
}

export async function getPeopleStatsAction(orgId: string, workspace: string): Promise<{ data?: PeopleStats; error?: string }> {
  const auth = await requirePeopleAdmin(orgId, workspace);
  if (auth.error) return { error: auth.error };

  const admin = createServiceClient();
  const [{ data: profiles }, { data: employees }, { data: teamMembers }] = await Promise.all([
    admin.from("profiles").select("id, role, status, employee_id"),
    admin.from("employees").select("profile_id, department_id, employee_code").eq("organization_id", orgId),
    admin.from("team_members").select("id, is_active, is_visible"),
  ]);

  const empMap = new Map((employees ?? []).map((e) => [e.profile_id, e]));
  const rows = profiles ?? [];

  const activeEmployees = rows.filter((p) => p.status === "active" && p.role !== "client").length;
  const pendingApprovals = rows.filter((p) => p.status === "pending").length;
  const invitedAccounts = rows.filter((p) => p.status === "invited").length;
  const suspendedAccounts = rows.filter((p) => p.status === "suspended" || p.status === "rejected").length;
  const formerEmployees = rows.filter((p) => p.status === "archived").length;
  const clientsCount = rows.filter((p) => p.role === "client").length;
  const unassignedDepartmentCount = rows.filter(
    (p) => p.status === "active" && p.role !== "client" && !empMap.get(p.id)?.department_id
  ).length;
  const missingEmployeeIdCount = rows.filter(
    (p) => p.status === "active" && p.role !== "client" && !p.employee_id && !empMap.get(p.id)?.employee_code
  ).length;

  const tmRows = teamMembers ?? [];
  const publicPublishedCount = tmRows.filter((t) => t.is_active !== false && t.is_visible !== false).length;
  const publicPendingCount = tmRows.filter((t) => t.is_active !== false && t.is_visible === false).length;

  return {
    data: {
      activeEmployees,
      pendingApprovals,
      invitedAccounts,
      suspendedAccounts,
      formerEmployees,
      clientsCount,
      unassignedDepartmentCount,
      missingEmployeeIdCount,
      publicPublishedCount,
      publicPendingCount,
    },
  };
}

export async function getPeopleDirectoryAction(params: {
  orgId: string;
  workspace: string;
  tab?: string;
  search?: string;
  departmentId?: string;
  role?: string;
  status?: string;
  page?: number;
  limit?: number;
}): Promise<{ rows: PeopleDirectoryRow[]; totalCount: number; error?: string }> {
  const auth = await requirePeopleAdmin(params.orgId, params.workspace);
  if (auth.error) return { rows: [], totalCount: 0, error: auth.error };

  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 25));
  const offset = (page - 1) * limit;

  const { data, error } = await auth.supabase.rpc("prolx_people_directory", {
    p_org: params.orgId,
    p_workspace: params.workspace,
    p_tab: params.tab ?? "active",
    p_search: params.search ?? "",
    p_department: params.departmentId && params.departmentId !== "all" ? params.departmentId : null,
    p_role: params.role && params.role !== "all" ? params.role : null,
    p_status: params.status && params.status !== "all" ? params.status : null,
    p_offset: offset,
    p_limit: limit,
  });

  if (!error && data) {
    const rows = data as PeopleDirectoryRow[];
    const totalCount = rows.length > 0 ? Number(rows[0].total_count ?? rows.length) : 0;
    return { rows, totalCount };
  }

  return { rows: [], totalCount: 0, error: error?.message ?? "Failed to load people directory" };
}

export async function getUserDetailAction(orgId: string, workspace: string, profileId: string) {
  const auth = await requirePeopleAdmin(orgId, workspace);
  if (auth.error) return { error: auth.error };

  const admin = createServiceClient();
  const [
    profileRes,
    employeeRes,
    rolesRes,
    teamMembershipsRes,
    publicProfileRes,
    auditRes,
  ] = await Promise.all([
    admin.from("profiles").select("*").eq("id", profileId).maybeSingle(),
    admin.from("employees").select("*").eq("profile_id", profileId).eq("organization_id", orgId).maybeSingle(),
    admin
      .from("workspace_roles")
      .select("id, workspace, department_id, expires_at, granted_at, revoked_at, granted_by")
      .eq("profile_id", profileId)
      .eq("organization_id", orgId)
      .order("granted_at", { ascending: false }),
    admin
      .from("team_memberships")
      .select("id, team_id, role_in_team, joined_at, teams(id, name, department_id)")
      .eq("profile_id", profileId),
    admin.from("team_members").select("*").eq("linked_user_id", profileId).maybeSingle(),
    admin
      .from("prolx_audit_logs")
      .select("id, action, resource, workspace, changes, created_at, actor_id")
      .eq("organization_id", orgId)
      .eq("resource_id", profileId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (profileRes.error || !profileRes.data) {
    return { error: "User record not found." };
  }

  return {
    data: {
      profile: profileRes.data,
      employee: employeeRes.data,
      workspaceRoles: rolesRes.data ?? [],
      teamMemberships: teamMembershipsRes.data ?? [],
      publicProfile: publicProfileRes.data,
      auditLogs: auditRes.data ?? [],
    },
  };
}

const createUserSchema = z.object({
  orgId: z.string().uuid(),
  workspace: z.string(),
  mode: z.enum(["invite", "create"]),
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(160),
  password: z.string().min(8).max(128).optional(),
  role: z.enum(["staff", "hr_manager", "project_manager", "team_lead", "client", "admin"]).default("staff"),
  departmentId: z.string().uuid().nullable().optional(),
  designation: z.string().trim().max(160).nullable().optional(),
  joiningDate: z.string().nullable().optional(),
  workspaces: z.array(z.enum(["staff", "hr", "management", "team", "sales", "finance", "executive"])).optional(),
});

export async function createOrInviteUserAction(input: z.infer<typeof createUserSchema>) {
  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) return { error: "Please provide valid user details." };

  const v = parsed.data;
  const requireExec = v.role === "admin" || (v.workspaces ?? []).includes("executive");
  const auth = await requirePeopleAdmin(v.orgId, v.workspace, requireExec);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  const admin = createServiceClient();
  const normalizedEmail = v.email.toLowerCase();

  // Check duplicate email
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id, status")
    .eq("email", normalizedEmail)
    .maybeSingle();

  if (existingProfile) {
    return { error: `An account with email ${normalizedEmail} already exists (${existingProfile.status}).` };
  }

  let userId: string;
  const status = v.mode === "invite" ? "invited" : "active";

  if (v.mode === "invite") {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    const { data: invited, error: invErr } = await admin.auth.admin.inviteUserByEmail(normalizedEmail, {
      data: { full_name: v.fullName, role: v.role },
      redirectTo: `${siteUrl}/auth/callback?redirect_to=/dashboard/reset-password`,
    });
    if (invErr || !invited.user) {
      return { error: invErr?.message ?? "Failed to send invitation email." };
    }
    userId = invited.user.id;
  } else {
    if (!v.password || v.password.length < 8) {
      return { error: "Password must be at least 8 characters when creating an account directly." };
    }
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password: v.password,
      email_confirm: true,
      user_metadata: { full_name: v.fullName, role: v.role },
    });
    if (createErr || !created.user) {
      return { error: createErr?.message ?? "Failed to create user account." };
    }
    userId = created.user.id;
  }

  const empCode = v.role === "client" ? null : await generateNextEmployeeCode(admin);

  await admin.from("profiles").upsert({
    id: userId,
    email: normalizedEmail,
    full_name: v.fullName,
    role: v.role,
    status,
    employee_id: empCode,
    designation: v.designation ?? null,
    joining_date: v.joiningDate || null,
    invited_at: v.mode === "invite" ? new Date().toISOString() : null,
    invited_by: v.mode === "invite" ? auth.user.id : null,
  });

  if (v.role !== "client") {
    await admin.from("employees").upsert({
      profile_id: userId,
      organization_id: v.orgId,
      department_id: v.departmentId ?? null,
      designation: v.designation ?? null,
      employee_code: empCode,
      joining_date: v.joiningDate || null,
      employment_status: status === "active" ? "active" : "onboarding",
    });
  }

  // Assign requested workspaces + base-role-implied workspaces (deduplicated)
  const roleImpliedWorkspaces: Workspace[] =
    v.role === "hr_manager"
      ? ["hr"]
      : v.role === "project_manager"
        ? ["management"]
        : v.role === "team_lead"
          ? ["team"]
          : [];
  const requestedWorkspaces = Array.from(
    new Set<Workspace>([...(v.workspaces ?? []), ...roleImpliedWorkspaces])
  ).filter((w) => w !== "staff");

  for (const ws of requestedWorkspaces) {
    if (ws === "team" && !v.departmentId) continue;
    await ensureActiveWorkspaceRole(admin, {
      orgId: v.orgId,
      profileId: userId,
      workspace: ws,
      departmentId: ws === "team" ? v.departmentId ?? null : null,
      grantedBy: auth.user.id,
    });
  }

  await logPeopleAudit(v.orgId, auth.user.id, v.workspace, `user_${v.mode}`, "profiles", userId, {
    email: normalizedEmail,
    role: v.role,
    status,
    employee_code: empCode,
    workspaces: requestedWorkspaces,
  });

  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/workspaces");
  return { success: v.mode === "invite" ? `Invitation sent to ${normalizedEmail}.` : `Account created for ${v.fullName} (${empCode ?? "Client"}).`, userId };
}

export async function updateAccountLifecycleAction(params: {
  orgId: string;
  workspace: string;
  profileId: string;
  action: "approve" | "reject" | "suspend" | "reactivate" | "archive" | "delete_restricted";
  reason?: string;
  confirmEmail?: string;
}) {
  const requireExec = params.action === "delete_restricted" || params.action === "archive";
  const auth = await requirePeopleAdmin(params.orgId, params.workspace, requireExec);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  if (params.profileId === auth.user.id && ["suspend", "reject", "archive", "delete_restricted"].includes(params.action)) {
    return { error: "You cannot suspend, archive, or delete your own active session account." };
  }

  const admin = createServiceClient();
  const { data: target } = await admin
    .from("profiles")
    .select("id, email, full_name, role, status, employee_id")
    .eq("id", params.profileId)
    .single();

  if (!target) return { error: "Target account not found." };

  // Protect final legitimate Super Admin
  if (target.role === "admin" && ["suspend", "reject", "archive", "delete_restricted"].includes(params.action)) {
    const { count } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin")
      .eq("status", "active")
      .neq("id", target.id);
    if (!count || count < 1) {
      return { error: "Protected operation: cannot suspend, archive, or remove the final active Super Admin." };
    }
  }

  if (params.action === "delete_restricted") {
    if ((params.confirmEmail ?? "").trim().toLowerCase() !== (target.email ?? "").trim().toLowerCase()) {
      return { error: "Type the user's exact email address to confirm restricted deletion." };
    }
    // Check historical dependencies before allowing hard delete
    const [attCount, leaveCount, letterCount, invCount] = await Promise.all([
      admin.from("attendance").select("id", { count: "exact", head: true }).eq("user_id", target.id),
      admin.from("leave_requests").select("id", { count: "exact", head: true }).eq("profile_id", target.id),
      admin.from("company_letters").select("id", { count: "exact", head: true }).eq("user_id", target.id),
      admin.from("invoices").select("id", { count: "exact", head: true }).eq("client_id", target.id),
    ]);
    const totalDeps = (attCount.count ?? 0) + (leaveCount.count ?? 0) + (letterCount.count ?? 0) + (invCount.count ?? 0);
    if (totalDeps > 0) {
      return {
        error: `Cannot hard-delete: ${totalDeps} historical business records (attendance, leave, letters, or invoices) exist. Use Archive instead to preserve audit integrity.`,
      };
    }
    // Revoke all workspace grants, soft-remove from conversations, and archive/delete auth user
    await admin.from("workspace_roles").update({ revoked_at: new Date().toISOString(), revoked_by: auth.user.id }).eq("profile_id", target.id).is("revoked_at", null);
    await admin.from("prolx_conversation_members").update({ removed_at: new Date().toISOString() }).eq("profile_id", target.id);
    await logPeopleAudit(params.orgId, auth.user.id, params.workspace, "user_deleted_restricted", "profiles", target.id, {
      email: target.email,
      reason: params.reason ?? "Administrative deletion",
    });
    const { error: delAuthErr } = await admin.auth.admin.deleteUser(target.id);
    if (delAuthErr) return { error: delAuthErr.message };
    revalidatePath("/dashboard/workspaces");
    return { success: `Account ${target.email} permanently removed.` };
  }

  const nextStatusMap = {
    approve: "active",
    reactivate: "active",
    reject: "rejected",
    suspend: "suspended",
    archive: "archived",
  } as const;

  const nextStatus = nextStatusMap[params.action];
  const empCode =
    nextStatus === "active" && target.role !== "client" && !target.employee_id
      ? await generateNextEmployeeCode(admin)
      : target.employee_id;

  const profilePatch: Record<string, unknown> = {
    status: nextStatus,
    employee_id: empCode,
    updated_at: new Date().toISOString(),
  };

  if (params.action === "suspend") {
    profilePatch.suspended_at = new Date().toISOString();
    profilePatch.suspended_reason = params.reason ?? null;
  } else if (params.action === "archive") {
    profilePatch.archived_at = new Date().toISOString();
    profilePatch.archived_reason = params.reason ?? null;
  } else if (params.action === "reactivate" || params.action === "approve") {
    profilePatch.suspended_at = null;
    profilePatch.suspended_reason = null;
  }

  const { error: updErr } = await admin.from("profiles").update(profilePatch).eq("id", target.id);
  if (updErr) return { error: updErr.message };

  if (target.role !== "client") {
    await admin.from("employees").upsert({
      profile_id: target.id,
      organization_id: params.orgId,
      employee_code: empCode,
      employment_status:
        nextStatus === "active" ? "active" : nextStatus === "archived" ? "terminated" : "suspended",
      updated_at: new Date().toISOString(),
    });
  }

  // If suspending, rejecting, or archiving: revoke active workspace roles and remove from active group chats
  if (["suspend", "reject", "archive"].includes(params.action)) {
    await admin
      .from("workspace_roles")
      .update({ revoked_at: new Date().toISOString(), revoked_by: auth.user.id })
      .eq("profile_id", target.id)
      .eq("organization_id", params.orgId)
      .is("revoked_at", null);
  }

  await logPeopleAudit(params.orgId, auth.user.id, params.workspace, `user_${params.action}`, "profiles", target.id, {
    before_status: target.status,
    after_status: nextStatus,
    reason: params.reason ?? null,
  });

  revalidatePath("/dashboard/workspaces");
  return { success: `Account status updated to ${nextStatus}.` };
}

export async function initiatePasswordResetAction(orgId: string, workspace: string, profileId: string) {
  const auth = await requirePeopleAdmin(orgId, workspace);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  const admin = createServiceClient();
  const { data: target } = await admin.from("profiles").select("email").eq("id", profileId).single();
  if (!target?.email) return { error: "User email not found." };

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const { error } = await admin.auth.resetPasswordForEmail(target.email, {
    redirectTo: `${siteUrl}/auth/callback?redirect_to=/dashboard/reset-password`,
  });
  if (error) return { error: error.message };

  await admin.from("profiles").update({ last_password_reset_at: new Date().toISOString() }).eq("id", profileId);
  await logPeopleAudit(orgId, auth.user.id, workspace, "password_reset_initiated", "profiles", profileId, { email: target.email });

  return { success: `Password recovery link sent to ${target.email}.` };
}

export async function updateEmployeeRecordAction(params: {
  orgId: string;
  workspace: string;
  profileId: string;
  fullName: string;
  phone?: string | null;
  bio?: string | null;
  designation?: string | null;
  employeeCode?: string | null;
  employmentType?: string;
  employmentStatus?: string;
  joiningDate?: string | null;
  workArrangement?: "onsite" | "hybrid" | "remote";
  officeId?: string | null;
  workScheduleId?: string | null;
}) {
  const auth = await requirePeopleAdmin(params.orgId, params.workspace);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  const admin = createServiceClient();
  const cleanCode = params.employeeCode?.trim().toUpperCase() || null;

  const { error: pErr } = await admin
    .from("profiles")
    .update({
      full_name: params.fullName.trim(),
      phone: params.phone?.trim() || null,
      bio: params.bio?.trim() || null,
      designation: params.designation?.trim() || null,
      employee_id: cleanCode,
      joining_date: params.joiningDate || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.profileId);

  if (pErr) return { error: pErr.message };

  const { error: eErr } = await admin.from("employees").upsert({
    profile_id: params.profileId,
    organization_id: params.orgId,
    designation: params.designation?.trim() || null,
    employee_code: cleanCode,
    employment_type: params.employmentType || "full_time",
    employment_status: params.employmentStatus || "active",
    joining_date: params.joiningDate || null,
    work_arrangement: params.workArrangement || "onsite",
    office_id: params.officeId || null,
    work_schedule_id: params.workScheduleId || null,
    updated_at: new Date().toISOString(),
  });

  if (eErr) return { error: eErr.message };

  await logPeopleAudit(params.orgId, auth.user.id, params.workspace, "employee_updated", "profiles", params.profileId, {
    designation: params.designation,
    employee_code: cleanCode,
    employment_status: params.employmentStatus,
  });

  revalidatePath("/dashboard/workspaces");
  return { success: "Employee profile & employment record saved." };
}

export async function updateDepartmentAndTeamsAction(params: {
  orgId: string;
  workspace: string;
  profileId: string;
  departmentId: string | null;
  managerId: string | null;
  teamIds: string[];
}) {
  const auth = await requirePeopleAdmin(params.orgId, params.workspace);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  if (params.managerId === params.profileId) {
    return { error: "An employee cannot be their own reporting manager." };
  }

  const admin = createServiceClient();
  const { error: eErr } = await admin.from("employees").upsert({
    profile_id: params.profileId,
    organization_id: params.orgId,
    department_id: params.departmentId,
    manager_id: params.managerId,
    updated_at: new Date().toISOString(),
  });
  if (eErr) return { error: eErr.message };

  // Sync reporting_manager_id on profiles for legacy compatibility
  await admin
    .from("profiles")
    .update({ reporting_manager_id: params.managerId, updated_at: new Date().toISOString() })
    .eq("id", params.profileId);

  // Sync team memberships
  await admin.from("team_memberships").delete().eq("profile_id", params.profileId);
  if (params.teamIds.length > 0) {
    await admin.from("team_memberships").insert(
      params.teamIds.map((teamId) => ({
        team_id: teamId,
        profile_id: params.profileId,
        role_in_team: "member",
      }))
    );
  }

  await logPeopleAudit(params.orgId, auth.user.id, params.workspace, "department_team_updated", "employees", params.profileId, {
    department_id: params.departmentId,
    manager_id: params.managerId,
    team_count: params.teamIds.length,
  });

  revalidatePath("/dashboard/workspaces");
  return { success: "Department, reporting manager, and team memberships updated." };
}

export async function grantOrRevokeWorkspaceAction(params: {
  orgId: string;
  workspace: string;
  profileId: string;
  action: "grant" | "revoke";
  targetWorkspace?: Workspace;
  departmentId?: string | null;
  expiresAt?: string | null;
  grantId?: string;
}) {
  const auth = await requirePeopleAdmin(params.orgId, params.workspace, true);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  if (params.action === "grant") {
    if (!params.targetWorkspace) return { error: "Select a workspace role to grant." };
    const scopedDeptId = params.targetWorkspace === "team" ? params.departmentId ?? null : null;
    if (params.targetWorkspace === "team" && !scopedDeptId) {
      return { error: "Department Head / Team Lead access requires selecting a department." };
    }

    const admin = createServiceClient();
    const { data: target } = await admin
      .from("profiles")
      .select("status, role, full_name")
      .eq("id", params.profileId)
      .single();
    if (!target || target.status !== "active") {
      return { error: "Only active accounts can be granted workspace roles." };
    }
    if (target.role === "client") {
      return { error: "Client accounts cannot be granted internal staff workspaces." };
    }

    if (scopedDeptId) {
      const { data: dept } = await admin
        .from("departments")
        .select("id, organization_id")
        .eq("id", scopedDeptId)
        .eq("organization_id", params.orgId)
        .is("archived_at", null)
        .maybeSingle();
      if (!dept) {
        return { error: "Selected department is invalid or archived for this organization." };
      }
    }

    // Automatically close any expired grants so re-granting never collides with unique index workspace_roles_current
    await closeExpiredWorkspaceGrants(admin, params.orgId, params.profileId, params.targetWorkspace, scopedDeptId, auth.user.id);

    // Prevent duplicate equivalent active grant
    let dupQuery = admin
      .from("workspace_roles")
      .select("id")
      .eq("profile_id", params.profileId)
      .eq("organization_id", params.orgId)
      .eq("workspace", params.targetWorkspace)
      .is("revoked_at", null);

    if (scopedDeptId) {
      dupQuery = dupQuery.eq("department_id", scopedDeptId);
    } else {
      dupQuery = dupQuery.is("department_id", null);
    }

    const { data: existing } = await dupQuery.maybeSingle();
    if (existing) {
      return { error: "This user already has an active grant for the selected workspace and scope." };
    }

    const { error } = await admin.from("workspace_roles").insert({
      profile_id: params.profileId,
      organization_id: params.orgId,
      workspace: params.targetWorkspace,
      department_id: scopedDeptId,
      expires_at: params.expiresAt ? new Date(`${params.expiresAt}T23:59:59Z`).toISOString() : null,
      granted_by: auth.user.id,
    });
    if (error) return { error: error.message };

    await logPeopleAudit(params.orgId, auth.user.id, params.workspace, "workspace_granted", "profiles", params.profileId, {
      workspace: params.targetWorkspace,
      department_id: scopedDeptId,
      expires_at: params.expiresAt ?? null,
    });

    await notifyWorkspacePermissionChange(
      admin,
      params.orgId,
      params.profileId,
      `Workspace Access Granted: ${workspaceTitles[params.targetWorkspace]}`,
      `You have been granted access to the ${workspaceTitles[params.targetWorkspace]} workspace. Use the workspace switcher to open it.`
    );

    revalidatePath("/dashboard", "layout");
    revalidatePath("/dashboard/workspaces");
    return { success: `${workspaceTitles[params.targetWorkspace]} workspace access granted.` };
  } else {
    if (!params.grantId) return { error: "Missing grant ID." };
    const admin = createServiceClient();
    const { data: grantRow, error: fetchErr } = await admin
      .from("workspace_roles")
      .select("id, profile_id, organization_id, workspace, department_id, revoked_at")
      .eq("id", params.grantId)
      .eq("organization_id", params.orgId)
      .maybeSingle();

    if (fetchErr || !grantRow) {
      return { error: "Workspace grant record not found." };
    }
    if (grantRow.profile_id === auth.user.id && grantRow.workspace === "executive") {
      return { error: "You cannot revoke your own Executive / Super Admin workspace." };
    }

    const revokedAt = new Date().toISOString();
    const { error: revokeErr } = await admin
      .from("workspace_roles")
      .update({ revoked_at: revokedAt, revoked_by: auth.user.id })
      .eq("id", grantRow.id);
    if (revokeErr) return { error: revokeErr.message };

    // If a legacy base role would otherwise re-derive this same workspace, normalize base role to 'staff'
    const legacyRoleForWorkspace: Record<string, string> = {
      hr: "hr_manager",
      management: "project_manager",
      team: "team_lead",
    };
    const matchingLegacyRole = legacyRoleForWorkspace[grantRow.workspace];
    if (matchingLegacyRole) {
      await admin
        .from("profiles")
        .update({ role: "staff", updated_at: revokedAt })
        .eq("id", grantRow.profile_id)
        .eq("role", matchingLegacyRole);
    }

    // If department leadership links would otherwise re-derive this workspace, clear matching link cleanly
    if (grantRow.workspace === "team" && grantRow.department_id) {
      await admin
        .from("departments")
        .update({ head_id: null, updated_at: revokedAt })
        .eq("id", grantRow.department_id)
        .eq("head_id", grantRow.profile_id);
      await admin
        .from("teams")
        .update({ lead_id: null })
        .eq("department_id", grantRow.department_id)
        .eq("lead_id", grantRow.profile_id);
    } else if (grantRow.workspace === "management") {
      await admin
        .from("departments")
        .update({ corporate_manager_id: null, updated_at: revokedAt })
        .eq("organization_id", params.orgId)
        .eq("corporate_manager_id", grantRow.profile_id);
    }

    await logPeopleAudit(params.orgId, auth.user.id, params.workspace, "workspace_revoked", "profiles", grantRow.profile_id, {
      grant_id: grantRow.id,
      workspace: grantRow.workspace,
      department_id: grantRow.department_id,
    });

    const label = workspaceTitles[grantRow.workspace as Workspace] ?? grantRow.workspace;
    await notifyWorkspacePermissionChange(
      admin,
      params.orgId,
      grantRow.profile_id,
      `Workspace Access Revoked: ${label}`,
      `Your access to the ${label} workspace has been revoked by administration.`
    );

    revalidatePath("/dashboard", "layout");
    revalidatePath("/dashboard/workspaces");
    return { success: `${label} workspace access revoked.` };
  }
}

export async function bulkAssignPeopleAction(params: {
  orgId: string;
  workspace: string;
  profileIds: string[];
  action: "department" | "workspace";
  departmentId?: string | null;
  targetWorkspace?: Workspace;
}) {
  const requireExec = params.action === "workspace";
  const auth = await requirePeopleAdmin(params.orgId, params.workspace, requireExec);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  if (params.profileIds.length === 0) return { error: "Select at least one person." };
  const admin = createServiceClient();

  if (params.action === "department") {
    if (!params.departmentId) return { error: "Select a target department." };
    for (const id of params.profileIds) {
      await admin.from("employees").upsert({
        profile_id: id,
        organization_id: params.orgId,
        department_id: params.departmentId,
        updated_at: new Date().toISOString(),
      });
    }
    await logPeopleAudit(params.orgId, auth.user.id, params.workspace, "bulk_department_assign", "employees", params.departmentId, {
      count: params.profileIds.length,
    });
    revalidatePath("/dashboard/workspaces");
    return { success: `Assigned ${params.profileIds.length} employees to department.` };
  }

  if (params.action === "workspace") {
    if (!params.targetWorkspace) return { error: "Select a workspace role." };
    const scopedDeptId = params.targetWorkspace === "team" ? params.departmentId ?? null : null;
    if (params.targetWorkspace === "team" && !scopedDeptId) {
      return { error: "Department scope is required for Department Head / Team Lead." };
    }
    let granted = 0;
    let alreadyHad = 0;
    let failed = 0;
    let lastError: string | null = null;

    for (const id of params.profileIds) {
      const { data: p } = await admin.from("profiles").select("status, role").eq("id", id).single();
      if (!p || p.status !== "active" || p.role === "client") {
        failed++;
        continue;
      }
      await closeExpiredWorkspaceGrants(admin, params.orgId, id, params.targetWorkspace, scopedDeptId, auth.user.id);

      let dupQuery = admin
        .from("workspace_roles")
        .select("id")
        .eq("profile_id", id)
        .eq("organization_id", params.orgId)
        .eq("workspace", params.targetWorkspace)
        .is("revoked_at", null);
      if (scopedDeptId) dupQuery = dupQuery.eq("department_id", scopedDeptId);
      else dupQuery = dupQuery.is("department_id", null);

      const { data: existing } = await dupQuery.maybeSingle();
      if (existing) {
        alreadyHad++;
        continue;
      }

      const { error } = await admin.from("workspace_roles").insert({
        profile_id: id,
        organization_id: params.orgId,
        workspace: params.targetWorkspace,
        department_id: scopedDeptId,
        granted_by: auth.user.id,
      });
      if (error) {
        failed++;
        lastError = error.message;
      } else {
        granted++;
        await notifyWorkspacePermissionChange(
          admin,
          params.orgId,
          id,
          `Workspace Access Granted: ${workspaceTitles[params.targetWorkspace]}`,
          `You have been granted access to the ${workspaceTitles[params.targetWorkspace]} workspace.`
        );
      }
    }

    revalidatePath("/dashboard", "layout");
    revalidatePath("/dashboard/workspaces");
    if (granted === 0 && failed > 0) {
      return { error: lastError ?? "No selected accounts were eligible for this workspace grant." };
    }
    const label = workspaceTitles[params.targetWorkspace];
    const extra = alreadyHad > 0 ? ` (${alreadyHad} already had access)` : "";
    return { success: `Granted ${label} workspace to ${granted} active employee(s)${extra}.` };
  }

  return { error: "Unsupported bulk action." };
}

export async function upsertPublicTeamProfileAction(params: {
  orgId: string;
  workspace: string;
  profileId: string;
  fullName: string;
  publicDesignation: string;
  departmentName: string;
  departmentId: string | null;
  bio: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
  photoUrl: string;
  publicationStatus: "draft" | "pending_review" | "published" | "hidden" | "archived";
  showPhoto: boolean;
  showDesignation: boolean;
  showBio: boolean;
  isLeadership: boolean;
  featureOnHomepage: boolean;
  displayOrder: number;
  autoSyncAvatar: boolean;
}) {
  const auth = await requirePeopleAdmin(params.orgId, params.workspace);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  // Only executive or HR can publish directly; others can save as pending_review
  const effectiveStatus =
    params.publicationStatus === "published" && !["executive", "hr"].includes(params.workspace)
      ? "pending_review"
      : params.publicationStatus;

  const admin = createServiceClient();
  const { data: existing } = await admin
    .from("team_members")
    .select("id")
    .eq("linked_user_id", params.profileId)
    .maybeSingle();

  const payload = {
    linked_user_id: params.profileId,
    full_name: params.fullName.trim(),
    role: params.publicDesignation.trim() || "Team Member",
    department: params.departmentName.trim() || "Software Development",
    department_id: params.departmentId,
    bio: params.bio.trim(),
    linkedin_url: params.linkedinUrl.trim(),
    github_url: params.githubUrl.trim(),
    portfolio_url: params.portfolioUrl.trim(),
    photo_url: params.photoUrl.trim(),
    publication_status: effectiveStatus,
    is_visible: effectiveStatus === "published",
    is_active: effectiveStatus !== "archived",
    show_photo: params.showPhoto,
    show_designation: params.showDesignation,
    show_bio: params.showBio,
    is_leadership: params.isLeadership,
    feature_on_homepage: params.featureOnHomepage,
    display_order: Number(params.displayOrder) || 0,
    auto_sync_avatar: params.autoSyncAvatar,
    approved_by: effectiveStatus === "published" ? auth.user.id : null,
    approved_at: effectiveStatus === "published" ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  };

  if (existing) {
    const { error } = await admin.from("team_members").update(payload).eq("id", existing.id);
    if (error) return { error: error.message };
  } else {
    const { error } = await admin.from("team_members").insert(payload);
    if (error) return { error: error.message };
  }

  await logPeopleAudit(params.orgId, auth.user.id, params.workspace, "public_profile_updated", "team_members", params.profileId, {
    publication_status: effectiveStatus,
    is_leadership: params.isLeadership,
    feature_on_homepage: params.featureOnHomepage,
  });

  revalidatePath("/team");
  revalidatePath("/");
  revalidatePath("/dashboard/workspaces");
  return { success: `Public website profile saved (${effectiveStatus}).` };
}

export async function updateProfilePhotoAction(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Your session has expired." };

  const targetUserId = (formData.get("targetUserId") as string) || user.id;
  const orgId = formData.get("orgId") as string | null;
  const workspace = formData.get("workspace") as string | null;
  const actionType = (formData.get("actionType") as string) || "upload";

  if (targetUserId !== user.id) {
    if (!orgId || !workspace || !["executive", "hr"].includes(workspace)) {
      return { error: "Only Executive or HR administrators can update another employee's photo." };
    }
    const { data: can } = await supabase.rpc("prolx_can", { p_workspace: workspace, p_org: orgId, p_department: null });
    if (!can) return { error: "Workspace authorization denied." };
  }

  const admin = createServiceClient();
  const { data: profile } = await admin.from("profiles").select("avatar_url").eq("id", targetUserId).single();

  if (actionType === "remove") {
    await admin.from("profiles").update({ avatar_url: null, updated_at: new Date().toISOString() }).eq("id", targetUserId);
    if (profile?.avatar_url) await retireAvatar(profile.avatar_url);
    if (orgId && workspace) {
      await logPeopleAudit(orgId, user.id, workspace, "profile_photo_removed", "profiles", targetUserId, {});
    }
    revalidatePath("/dashboard/workspaces");
    return { data: null, success: "Profile photo removed." };
  }

  const file = formData.get("file") as File | null;
  if (!file) return { error: "Image file is required." };
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return { error: "Only JPEG, PNG, and WebP images are allowed." };
  }
  if (file.size > 5 * 1024 * 1024) {
    return { error: "Image must be smaller than 5 MB." };
  }

  const uploadFd = new FormData();
  uploadFd.set("file", file);
  uploadFd.set("bucket", "avatars");
  const uploadResult = await uploadImage(uploadFd);
  if (uploadResult.error || !uploadResult.data) {
    return { error: uploadResult.error || "Failed to upload image." };
  }

  const newUrl = uploadResult.data;
  const { error: updErr } = await admin
    .from("profiles")
    .update({ avatar_url: newUrl, updated_at: new Date().toISOString() })
    .eq("id", targetUserId);
  if (updErr) return { error: updErr.message };

  if (profile?.avatar_url && profile.avatar_url !== newUrl) {
    await retireAvatar(profile.avatar_url);
  }

  // Sync to public team_members ONLY if auto_sync_avatar is explicitly enabled
  const { data: tm } = await admin
    .from("team_members")
    .select("id, auto_sync_avatar, publication_status")
    .eq("linked_user_id", targetUserId)
    .maybeSingle();

  if (tm && tm.auto_sync_avatar) {
    await admin.from("team_members").update({ photo_url: newUrl, updated_at: new Date().toISOString() }).eq("id", tm.id);
    revalidatePath("/team");
    revalidatePath("/");
  }

  if (orgId && workspace) {
    await logPeopleAudit(orgId, user.id, workspace, "profile_photo_updated", "profiles", targetUserId, {
      synced_public: Boolean(tm?.auto_sync_avatar),
    });
  }

  revalidatePath("/dashboard/workspaces");
  return { data: newUrl, success: "Profile picture updated." };
}

export async function manageDepartmentOrTeamAction(params: {
  orgId: string;
  workspace: string;
  intent: "create_dept" | "update_dept" | "archive_dept" | "create_team" | "update_team" | "archive_team";
  id?: string;
  name?: string;
  description?: string;
  headId?: string | null;
  corporateManagerId?: string | null;
  departmentId?: string;
  leadId?: string | null;
  accentColor?: string;
}) {
  const auth = await requirePeopleAdmin(params.orgId, params.workspace);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  const admin = createServiceClient();

  if (params.intent === "create_dept") {
    if (!params.name?.trim()) return { error: "Department name is required." };
    const { data: created, error } = await admin
      .from("departments")
      .insert({
        organization_id: params.orgId,
        name: params.name.trim(),
        description: params.description?.trim() || null,
        head_id: params.headId || null,
        corporate_manager_id: params.corporateManagerId || null,
        accent_color: params.accentColor || "#008C83",
      })
      .select("id")
      .single();
    if (error) return { error: error.message };
    if (created?.id && params.headId) {
      await ensureActiveWorkspaceRole(admin, {
        orgId: params.orgId,
        profileId: params.headId,
        workspace: "team",
        departmentId: created.id,
        grantedBy: auth.user.id,
      });
    }
    if (params.corporateManagerId) {
      await ensureActiveWorkspaceRole(admin, {
        orgId: params.orgId,
        profileId: params.corporateManagerId,
        workspace: "management",
        departmentId: null,
        grantedBy: auth.user.id,
      });
    }
    revalidatePath("/dashboard", "layout");
    revalidatePath("/dashboard/workspaces");
    return { success: "Department created." };
  }

  if (params.intent === "update_dept" && params.id) {
    const { error } = await admin
      .from("departments")
      .update({
        ...(params.name?.trim() ? { name: params.name.trim() } : {}),
        description: params.description?.trim() || null,
        head_id: params.headId || null,
        corporate_manager_id: params.corporateManagerId || null,
        accent_color: params.accentColor || "#008C83",
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.id)
      .eq("organization_id", params.orgId);
    if (error) return { error: error.message };
    if (params.headId) {
      await ensureActiveWorkspaceRole(admin, {
        orgId: params.orgId,
        profileId: params.headId,
        workspace: "team",
        departmentId: params.id,
        grantedBy: auth.user.id,
      });
    }
    if (params.corporateManagerId) {
      await ensureActiveWorkspaceRole(admin, {
        orgId: params.orgId,
        profileId: params.corporateManagerId,
        workspace: "management",
        departmentId: null,
        grantedBy: auth.user.id,
      });
    }
    revalidatePath("/dashboard", "layout");
    revalidatePath("/dashboard/workspaces");
    return { success: "Department leadership and details updated." };
  }

  if (params.intent === "archive_dept" && params.id) {
    const { count } = await admin
      .from("employees")
      .select("profile_id", { count: "exact", head: true })
      .eq("department_id", params.id)
      .eq("employment_status", "active");
    if ((count ?? 0) > 0) {
      return { error: `Cannot archive: ${count} active employees are still assigned to this department.` };
    }
    await admin.from("departments").update({ archived_at: new Date().toISOString() }).eq("id", params.id);
    revalidatePath("/dashboard/workspaces");
    return { success: "Department archived." };
  }

  if (params.intent === "create_team") {
    if (!params.name?.trim() || !params.departmentId) return { error: "Team name and department are required." };
    const { error } = await admin.from("teams").insert({
      organization_id: params.orgId,
      department_id: params.departmentId,
      name: params.name.trim(),
      description: params.description?.trim() || null,
      lead_id: params.leadId || null,
    });
    if (error) return { error: error.message };
    revalidatePath("/dashboard/workspaces");
    return { success: "Team created." };
  }

  if (params.intent === "update_team" && params.id) {
    const { error } = await admin
      .from("teams")
      .update({
        ...(params.name?.trim() ? { name: params.name.trim() } : {}),
        description: params.description?.trim() || null,
        lead_id: params.leadId || null,
      })
      .eq("id", params.id)
      .eq("organization_id", params.orgId);
    if (error) return { error: error.message };
    revalidatePath("/dashboard/workspaces");
    return { success: "Team updated." };
  }

  if (params.intent === "archive_team" && params.id) {
    await admin.from("teams").update({ archived_at: new Date().toISOString() }).eq("id", params.id);
    revalidatePath("/dashboard/workspaces");
    return { success: "Team archived." };
  }

  return { error: "Unsupported operation." };
}

export async function convertCandidateToEmployeeAction(params: {
  orgId: string;
  workspace: string;
  applicationId: string;
  departmentId: string | null;
  designation: string;
  joiningDate: string;
}) {
  const auth = await requirePeopleAdmin(params.orgId, params.workspace);
  if (auth.error || !auth.user) return { error: auth.error ?? "Unauthorized" };

  const admin = createServiceClient();
  const { data: app } = await admin
    .from("recruitment_applications")
    .select("*")
    .eq("id", params.applicationId)
    .single();
  if (!app) return { error: "Candidate application not found." };

  const email = String(app.candidate_email || app.email || "").trim().toLowerCase();
  const fullName = String(app.candidate_name || app.full_name || "New Employee").trim();
  if (!email) return { error: "Candidate email is missing." };

  // Check if account already exists
  const { data: existing } = await admin.from("profiles").select("id, status, employee_id").eq("email", email).maybeSingle();
  let profileId = existing?.id;

  if (!profileId) {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    const { data: invited, error: invErr } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName, role: "staff" },
      redirectTo: `${siteUrl}/auth/callback?redirect_to=/dashboard/reset-password`,
    });
    if (invErr || !invited.user) return { error: invErr?.message ?? "Failed to invite candidate." };
    profileId = invited.user.id;
  }

  const empCode = existing?.employee_id || (await generateNextEmployeeCode(admin));

  await admin.from("profiles").upsert({
    id: profileId,
    email,
    full_name: fullName,
    role: "staff",
    status: existing?.status === "active" ? "active" : "invited",
    employee_id: empCode,
    designation: params.designation,
    joining_date: params.joiningDate,
  });

  await admin.from("employees").upsert({
    profile_id: profileId,
    organization_id: params.orgId,
    department_id: params.departmentId,
    designation: params.designation,
    employee_code: empCode,
    joining_date: params.joiningDate,
    employment_status: existing?.status === "active" ? "active" : "onboarding",
  });

  await admin.from("recruitment_applications").update({ stage: "hired" }).eq("id", params.applicationId);

  await logPeopleAudit(params.orgId, auth.user.id, params.workspace, "candidate_converted_to_employee", "profiles", profileId, {
    application_id: params.applicationId,
    employee_code: empCode,
  });

  revalidatePath("/dashboard/workspaces");
  return { success: `${fullName} (${empCode}) onboarded into People Management.` };
}

