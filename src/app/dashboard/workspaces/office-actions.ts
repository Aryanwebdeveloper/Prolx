"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  DEFAULT_ENTRY_RADIUS_M,
  DEFAULT_EXIT_RADIUS_M,
  DEFAULT_MAX_GPS_ACCURACY_M,
  ENTRY_CONFIRMATION_SECONDS,
  EXIT_CONFIRMATION_SECONDS,
} from "@/lib/prolx-os/attendance-config";
import { validateOfficeGeofenceInput } from "@/lib/prolx-os/geofence";
import { createServiceClient } from "@/lib/prolx-os/supabase-admin";
import { verifyWorkspacePermission } from "@/lib/prolx-os/workspace-permissions";

export type ManagedOfficeRecord = {
  id: string;
  organization_id: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  entry_radius_m: number;
  exit_radius_m: number;
  gps_accuracy_m: number;
  active: boolean;
  location_type: string;
  verification_status: string;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  assigned_employee_ids: string[];
  assigned_employee_count: number;
};

export type OfficeAuditHistoryItem = {
  id: number;
  action: string;
  office_id: string;
  office_name: string;
  actor_id: string;
  actor_name: string;
  actor_email: string | null;
  workspace: string;
  changes: Record<string, unknown>;
  created_at: string;
};

export type OfficeLocationReviewReport = {
  id: number;
  office_id: string;
  office_name: string;
  reporter_id: string;
  reporter_name: string;
  reporter_email: string | null;
  observed_lat: number | null;
  observed_lng: number | null;
  observed_accuracy_m: number | null;
  observed_distance_m: number | null;
  classification: string | null;
  reason: string;
  resolved: boolean;
  resolution_note: string | null;
  created_at: string;
};

export type OfficesManagementBundle = {
  offices: ManagedOfficeRecord[];
  policyDefaults: {
    entry_radius_m: number;
    exit_radius_m: number;
    gps_accuracy_m: number;
    entry_confirmation_seconds: number;
    exit_confirmation_seconds: number;
    heartbeat_interval_seconds: number;
    policy_version: number;
  };
  employees: Array<{
    id: string;
    full_name: string;
    email: string | null;
    employee_code: string | null;
    department_id: string | null;
    department_name: string | null;
    office_id: string | null;
  }>;
  departments: Array<{ id: string; name: string }>;
  auditHistory: OfficeAuditHistoryItem[];
  reviewReports: OfficeLocationReviewReport[];
};

export async function getOfficesManagementBundle(orgId: string): Promise<{
  data?: OfficesManagementBundle;
  error?: string;
}> {
  const perm = await verifyWorkspacePermission(orgId, ["executive", "hr", "management", "team", "staff"]);
  if (!perm.authorized || !perm.access) {
    return { error: perm.error ?? "Unauthorized" };
  }

  const canManage = perm.access.grants.some((g) => g.workspace === "executive" || g.workspace === "hr");
  const admin = createServiceClient();

  const [officesRes, policyRes, empsRes, deptsRes, profilesRes, auditRes] = await Promise.all([
    admin.from("offices").select("*").eq("organization_id", orgId).order("active", { ascending: false }).order("name"),
    admin.from("attendance_policies").select("*").eq("organization_id", orgId).maybeSingle(),
    admin
      .from("employees")
      .select("profile_id, department_id, office_id, employee_code, employment_status")
      .eq("organization_id", orgId),
    admin
      .from("departments")
      .select("id, name")
      .eq("organization_id", orgId)
      .is("archived_at", null)
      .order("name"),
    admin
      .from("profiles")
      .select("id, full_name, email, role, status, employee_id"),
    canManage
      ? admin
          .from("prolx_audit_logs")
          .select("id, actor_id, workspace, action, resource, resource_id, changes, created_at")
          .eq("organization_id", orgId)
          .eq("resource", "office")
          .order("created_at", { ascending: false })
          .limit(60)
      : Promise.resolve({ data: [] }),
  ]);

  const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
  const deptMap = new Map((deptsRes.data ?? []).map((d) => [d.id, d.name]));
  const activeEmps = (empsRes.data ?? []).filter((e) => {
    const prof = profileMap.get(e.profile_id);
    return prof && prof.status === "active" && prof.role !== "client";
  });

  const offices: ManagedOfficeRecord[] = (officesRes.data ?? []).map((o) => {
    const assignedIds = activeEmps.filter((e) => e.office_id === o.id).map((e) => e.profile_id);
    return {
      id: o.id,
      organization_id: o.organization_id,
      name: o.name,
      address: o.address ?? null,
      latitude: o.latitude !== null && o.latitude !== undefined ? Number(o.latitude) : null,
      longitude: o.longitude !== null && o.longitude !== undefined ? Number(o.longitude) : null,
      entry_radius_m: Number(o.entry_radius_m ?? DEFAULT_ENTRY_RADIUS_M),
      exit_radius_m: Number(o.exit_radius_m ?? DEFAULT_EXIT_RADIUS_M),
      gps_accuracy_m: Number(o.gps_accuracy_m ?? DEFAULT_MAX_GPS_ACCURACY_M),
      active: Boolean(o.active),
      location_type: o.location_type ?? "main_office",
      verification_status: o.verification_status ?? "active",
      approved_by: o.approved_by ?? null,
      approved_at: o.approved_at ?? null,
      created_at: o.created_at,
      assigned_employee_ids: assignedIds,
      assigned_employee_count: assignedIds.length,
    };
  });

  const officeNameMap = new Map(offices.map((o) => [o.id, o.name]));
  const pol = policyRes.data;
  const policyDefaults = {
    entry_radius_m: Number(pol?.entry_radius_m ?? DEFAULT_ENTRY_RADIUS_M),
    exit_radius_m: Number(pol?.exit_radius_m ?? DEFAULT_EXIT_RADIUS_M),
    gps_accuracy_m: Number(pol?.gps_accuracy_m ?? DEFAULT_MAX_GPS_ACCURACY_M),
    entry_confirmation_seconds: Number(pol?.entry_confirmation_seconds ?? ENTRY_CONFIRMATION_SECONDS),
    exit_confirmation_seconds: Number(pol?.exit_confirmation_seconds ?? EXIT_CONFIRMATION_SECONDS),
    heartbeat_interval_seconds: Number(pol?.heartbeat_interval_seconds ?? 300),
    policy_version: Number(pol?.policy_version ?? 1),
  };

  const employees = activeEmps
    .map((e) => {
      const p = profileMap.get(e.profile_id)!;
      return {
        id: e.profile_id,
        full_name: p.full_name?.trim() || p.email || "Employee",
        email: p.email ?? null,
        employee_code: e.employee_code ?? p.employee_id ?? null,
        department_id: e.department_id ?? null,
        department_name: e.department_id ? (deptMap.get(e.department_id) ?? null) : null,
        office_id: e.office_id ?? null,
      };
    })
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  const resolvedReviewIds = new Set<number>();
  const resolutionNotes = new Map<number, string>();
  for (const log of auditRes.data ?? []) {
    if (log.action === "office_location_review_resolved") {
      const ch = (log.changes ?? {}) as Record<string, unknown>;
      const refId = Number(ch.review_audit_id);
      if (Number.isFinite(refId)) {
        resolvedReviewIds.add(refId);
        if (typeof ch.resolution_note === "string") {
          resolutionNotes.set(refId, ch.resolution_note);
        }
      }
    }
  }

  const auditHistory: OfficeAuditHistoryItem[] = [];
  const reviewReports: OfficeLocationReviewReport[] = [];

  for (const log of auditRes.data ?? []) {
    const actor = profileMap.get(log.actor_id);
    const changes = (log.changes ?? {}) as Record<string, unknown>;
    const officeName =
      (typeof changes.office_name === "string" && changes.office_name) ||
      officeNameMap.get(log.resource_id) ||
      "Office";

    if (log.action === "office_location_review_requested") {
      reviewReports.push({
        id: Number(log.id),
        office_id: log.resource_id,
        office_name: officeName,
        reporter_id: log.actor_id,
        reporter_name: actor?.full_name?.trim() || actor?.email || "Employee",
        reporter_email: actor?.email ?? null,
        observed_lat: typeof changes.observed_lat === "number" ? changes.observed_lat : null,
        observed_lng: typeof changes.observed_lng === "number" ? changes.observed_lng : null,
        observed_accuracy_m: typeof changes.observed_accuracy_m === "number" ? changes.observed_accuracy_m : null,
        observed_distance_m: typeof changes.observed_distance_m === "number" ? changes.observed_distance_m : null,
        classification: typeof changes.classification === "string" ? changes.classification : null,
        reason: typeof changes.reason === "string" ? changes.reason : "Reported inaccurate office coordinates",
        resolved: resolvedReviewIds.has(Number(log.id)),
        resolution_note: resolutionNotes.get(Number(log.id)) ?? null,
        created_at: log.created_at,
      });
    } else {
      auditHistory.push({
        id: Number(log.id),
        action: log.action,
        office_id: log.resource_id,
        office_name: officeName,
        actor_id: log.actor_id,
        actor_name: actor?.full_name?.trim() || actor?.email || "Administrator",
        actor_email: actor?.email ?? null,
        workspace: log.workspace,
        changes,
        created_at: log.created_at,
      });
    }
  }

  return {
    data: {
      offices,
      policyDefaults,
      employees: canManage ? employees : [],
      departments: deptsRes.data ?? [],
      auditHistory,
      reviewReports,
    },
  };
}

const saveOfficeSchema = z.object({
  orgId: z.string().uuid(),
  workspace: z.string(),
  officeId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().max(400).nullable().optional(),
  latitude: z.number(),
  longitude: z.number(),
  entryRadiusMeters: z.number().int(),
  exitRadiusMeters: z.number().int(),
  gpsAccuracyMeters: z.number().int(),
  entryConfirmationSeconds: z.number().int().min(5).max(600),
  exitConfirmationSeconds: z.number().int().min(10).max(900),
  active: z.boolean().default(true),
  capturedAccuracyMeters: z.number().nullable().optional(),
  sampleCount: z.number().int().min(0).max(20).optional(),
  allowLowAccuracySave: z.boolean().optional(),
  confirmOfficialUpdate: z.boolean().optional(),
  assignedDepartmentIds: z.array(z.string().uuid()).optional(),
  assignedProfileIds: z.array(z.string().uuid()).optional(),
});

export async function saveOfficeConfigurationAction(input: z.infer<typeof saveOfficeSchema>): Promise<{
  success?: string;
  error?: string;
  warnings?: string[];
  officeId?: string;
}> {
  const parsed = saveOfficeSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Please check all office name, coordinate, radius, and duration fields." };
  }
  const v = parsed.data;

  // Strictly enforce Executive or HR permission — ordinary staff can NEVER modify official office coordinates
  const perm = await verifyWorkspacePermission(v.orgId, ["executive", "hr"]);
  if (!perm.authorized || !perm.access) {
    return { error: perm.error ?? "Only authorized Administrators or HR can modify official office coordinates." };
  }

  const validation = validateOfficeGeofenceInput({
    latitude: v.latitude,
    longitude: v.longitude,
    entryRadiusMeters: v.entryRadiusMeters,
    exitRadiusMeters: v.exitRadiusMeters,
    gpsAccuracyMeters: v.gpsAccuracyMeters,
    entryConfirmationSeconds: v.entryConfirmationSeconds,
    exitConfirmationSeconds: v.exitConfirmationSeconds,
    capturedAccuracyMeters: v.capturedAccuracyMeters ?? null,
    allowLowAccuracySave: v.allowLowAccuracySave ?? false,
  });

  if (!validation.valid) {
    return { error: validation.errors.join(" "), warnings: validation.warnings };
  }

  if (validation.likelySwappedLatLng && !v.allowLowAccuracySave) {
    return {
      error: `${validation.warnings[0] ?? "Latitude and longitude appear swapped."} Verify coordinate order or confirm manual override.`,
      warnings: validation.warnings,
    };
  }

  const admin = createServiceClient();
  const actorId = perm.access.userId;
  const actorName = perm.access.profile?.full_name || perm.access.email || "Administrator";
  const nowIso = new Date().toISOString();

  let previousOffice: Record<string, unknown> | null = null;
  if (v.officeId) {
    const { data: existing, error: exErr } = await admin
      .from("offices")
      .select("*")
      .eq("id", v.officeId)
      .eq("organization_id", v.orgId)
      .maybeSingle();
    if (exErr || !existing) {
      return { error: "Target office record was not found in this organization." };
    }
    previousOffice = existing;

    const coordsChanged =
      Number(existing.latitude) !== Number(v.latitude.toFixed(6)) ||
      Number(existing.longitude) !== Number(v.longitude.toFixed(6)) ||
      Number(existing.entry_radius_m) !== v.entryRadiusMeters ||
      Number(existing.exit_radius_m) !== v.exitRadiusMeters;

    if (coordsChanged && !v.confirmOfficialUpdate) {
      return {
        error: "Please check the confirmation box before updating official office geofence coordinates.",
      };
    }
  }

  const officePayload = {
    organization_id: v.orgId,
    name: v.name.trim(),
    address: v.address?.trim() || null,
    latitude: Number(v.latitude.toFixed(6)),
    longitude: Number(v.longitude.toFixed(6)),
    entry_radius_m: v.entryRadiusMeters,
    exit_radius_m: v.exitRadiusMeters,
    gps_accuracy_m: v.gpsAccuracyMeters,
    active: v.active,
    verification_status: v.active ? "active" : "inactive",
    approved_by: actorId,
    approved_at: nowIso,
  };

  let savedOfficeId = v.officeId ?? null;
  if (savedOfficeId) {
    const { error: updErr } = await admin
      .from("offices")
      .update(officePayload)
      .eq("id", savedOfficeId)
      .eq("organization_id", v.orgId);
    if (updErr) return { error: updErr.message };
  } else {
    const { data: created, error: insErr } = await admin
      .from("offices")
      .insert(officePayload)
      .select("id")
      .single();
    if (insErr || !created) return { error: insErr?.message ?? "Failed to create office." };
    savedOfficeId = created.id;
  }

  // Snapshot and update confirmation timing defaults in attendance_policies while preserving historical policy_version snapshots
  const { data: currentPolicy } = await admin
    .from("attendance_policies")
    .select("*")
    .eq("organization_id", v.orgId)
    .maybeSingle();

  let nextPolicyVersion = Number(currentPolicy?.policy_version ?? 1);
  if (currentPolicy) {
    const timingChanged =
      Number(currentPolicy.entry_confirmation_seconds) !== v.entryConfirmationSeconds ||
      Number(currentPolicy.exit_confirmation_seconds) !== v.exitConfirmationSeconds;

    if (timingChanged) {
      await admin.from("attendance_policy_versions").insert({
        organization_id: v.orgId,
        policy_version: nextPolicyVersion,
        snapshot: currentPolicy,
        changed_by: actorId,
        changed_at: nowIso,
      });
      nextPolicyVersion += 1;
      await admin
        .from("attendance_policies")
        .update({
          entry_confirmation_seconds: v.entryConfirmationSeconds,
          exit_confirmation_seconds: v.exitConfirmationSeconds,
          policy_version: nextPolicyVersion,
          updated_by: actorId,
          updated_at: nowIso,
        })
        .eq("organization_id", v.orgId);
    }
  }

  // Apply employee & department assignments if specified
  let assignedCount = 0;
  if (savedOfficeId && (v.assignedDepartmentIds !== undefined || v.assignedProfileIds !== undefined)) {
    const targetProfileSet = new Set(v.assignedProfileIds ?? []);

    if ((v.assignedDepartmentIds ?? []).length > 0) {
      const { data: deptEmps } = await admin
        .from("employees")
        .select("profile_id")
        .eq("organization_id", v.orgId)
        .in("department_id", v.assignedDepartmentIds!);
      for (const row of deptEmps ?? []) targetProfileSet.add(row.profile_id);
    }

    if (v.officeId && v.assignedProfileIds !== undefined) {
      // Clear previous direct assignments to this office that were deselected (unless covered by selected departments)
      const { data: currentlyAssigned } = await admin
        .from("employees")
        .select("profile_id")
        .eq("organization_id", v.orgId)
        .eq("office_id", savedOfficeId);
      const toUnassign = (currentlyAssigned ?? [])
        .map((r) => r.profile_id)
        .filter((pid) => !targetProfileSet.has(pid));
      if (toUnassign.length > 0) {
        await admin
          .from("employees")
          .update({ office_id: null, updated_at: nowIso })
          .eq("organization_id", v.orgId)
          .in("profile_id", toUnassign);
      }
    }

    const toAssign = Array.from(targetProfileSet);
    if (toAssign.length > 0) {
      const { error: assignErr } = await admin
        .from("employees")
        .update({ office_id: savedOfficeId, updated_at: nowIso })
        .eq("organization_id", v.orgId)
        .in("profile_id", toAssign);
      if (!assignErr) assignedCount = toAssign.length;
    }
  }

  // Record comprehensive immutable audit history
  await admin.from("prolx_audit_logs").insert({
    organization_id: v.orgId,
    actor_id: actorId,
    workspace: v.workspace,
    action: v.officeId ? "office_updated" : "office_created",
    resource: "office",
    resource_id: savedOfficeId!,
    changes: {
      office_name: officePayload.name,
      effective_at: nowIso,
      administrator: actorName,
      administrator_email: perm.access.email,
      policy_version: nextPolicyVersion,
      captured_accuracy_m: v.capturedAccuracyMeters ?? null,
      gps_sample_count: v.sampleCount ?? null,
      assigned_employees_count: assignedCount,
      previous: previousOffice
        ? {
            name: previousOffice.name,
            address: previousOffice.address,
            latitude: Number(previousOffice.latitude),
            longitude: Number(previousOffice.longitude),
            entry_radius_m: Number(previousOffice.entry_radius_m),
            exit_radius_m: Number(previousOffice.exit_radius_m),
            gps_accuracy_m: Number(previousOffice.gps_accuracy_m),
            active: Boolean(previousOffice.active),
            entry_confirmation_seconds: currentPolicy?.entry_confirmation_seconds ?? null,
            exit_confirmation_seconds: currentPolicy?.exit_confirmation_seconds ?? null,
          }
        : null,
      new: {
        name: officePayload.name,
        address: officePayload.address,
        latitude: officePayload.latitude,
        longitude: officePayload.longitude,
        entry_radius_m: officePayload.entry_radius_m,
        exit_radius_m: officePayload.exit_radius_m,
        gps_accuracy_m: officePayload.gps_accuracy_m,
        active: officePayload.active,
        entry_confirmation_seconds: v.entryConfirmationSeconds,
        exit_confirmation_seconds: v.exitConfirmationSeconds,
      },
    },
  });

  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/workspaces", "layout");

  return {
    success: v.officeId
      ? `Office "${officePayload.name}" updated and synchronized to employee workspaces.`
      : `Office "${officePayload.name}" created and activated.`,
    warnings: validation.warnings,
    officeId: savedOfficeId!,
  };
}

export async function toggleOfficeStatusAction(params: {
  orgId: string;
  workspace: string;
  officeId: string;
  active: boolean;
}): Promise<{ success?: string; error?: string }> {
  const perm = await verifyWorkspacePermission(params.orgId, ["executive", "hr"]);
  if (!perm.authorized || !perm.access) {
    return { error: perm.error ?? "Unauthorized" };
  }

  const admin = createServiceClient();
  const { data: existing } = await admin
    .from("offices")
    .select("id, name, active, latitude, longitude")
    .eq("id", params.officeId)
    .eq("organization_id", params.orgId)
    .maybeSingle();

  if (!existing) return { error: "Office not found." };

  const nowIso = new Date().toISOString();
  const { error } = await admin
    .from("offices")
    .update({
      active: params.active,
      verification_status: params.active ? "active" : "inactive",
      approved_by: perm.access.userId,
      approved_at: nowIso,
    })
    .eq("id", params.officeId)
    .eq("organization_id", params.orgId);

  if (error) return { error: error.message };

  await admin.from("prolx_audit_logs").insert({
    organization_id: params.orgId,
    actor_id: perm.access.userId,
    workspace: params.workspace,
    action: params.active ? "office_activated" : "office_deactivated",
    resource: "office",
    resource_id: params.officeId,
    changes: {
      office_name: existing.name,
      effective_at: nowIso,
      administrator: perm.access.profile?.full_name || perm.access.email,
      previous: { active: existing.active, latitude: existing.latitude, longitude: existing.longitude },
      new: { active: params.active, latitude: existing.latitude, longitude: existing.longitude },
    },
  });

  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/workspaces", "layout");

  return {
    success: `Office "${existing.name}" marked ${params.active ? "Active" : "Inactive"}.`,
  };
}

const reviewRequestSchema = z.object({
  orgId: z.string().uuid(),
  officeId: z.string().uuid().nullable().optional(),
  officeName: z.string().trim().max(160).optional(),
  observedLat: z.number().min(-90).max(90).nullable().optional(),
  observedLng: z.number().min(-180).max(180).nullable().optional(),
  observedAccuracyMeters: z.number().min(0).max(50000).nullable().optional(),
  observedDistanceMeters: z.number().min(0).max(25000000).nullable().optional(),
  classification: z.string().trim().max(80).nullable().optional(),
  reason: z.string().trim().min(8, "Please describe the location discrepancy (at least 8 characters).").max(800),
});

/**
 * Employee-facing action: reports inaccurate office coordinates for Admin/HR review
 * WITHOUT directly modifying the official office geofence.
 */
export async function submitOfficeLocationReviewRequestAction(
  input: z.infer<typeof reviewRequestSchema>
): Promise<{ success?: string; error?: string }> {
  const parsed = reviewRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Provide a valid explanation for the review request." };
  }
  const v = parsed.data;

  const perm = await verifyWorkspacePermission(v.orgId, ["staff", "executive", "hr", "management", "team", "sales", "finance"]);
  if (!perm.authorized || !perm.access) {
    return { error: perm.error ?? "Sign in to submit an office location review request." };
  }

  const admin = createServiceClient();
  const reporterName = perm.access.profile?.full_name || perm.access.email || "Employee";
  const targetOfficeName = v.officeName?.trim() || "Assigned Office";
  const nowIso = new Date().toISOString();

  const { error: auditErr } = await admin.from("prolx_audit_logs").insert({
    organization_id: v.orgId,
    actor_id: perm.access.userId,
    workspace: "staff",
    action: "office_location_review_requested",
    resource: "office",
    resource_id: v.officeId ?? "unassigned",
    changes: {
      office_name: targetOfficeName,
      observed_lat: v.observedLat ?? null,
      observed_lng: v.observedLng ?? null,
      observed_accuracy_m: v.observedAccuracyMeters ?? null,
      observed_distance_m: v.observedDistanceMeters ?? null,
      classification: v.classification ?? null,
      reason: v.reason,
      requested_at: nowIso,
    },
  });

  if (auditErr) return { error: auditErr.message };

  // Notify active Super Admins and HR managers so they can inspect and recapture office GPS if needed
  const [{ data: admins }, { data: hrGrants }] = await Promise.all([
    admin.from("profiles").select("id").eq("status", "active").in("role", ["admin", "hr_manager"]),
    admin
      .from("workspace_roles")
      .select("profile_id")
      .eq("organization_id", v.orgId)
      .in("workspace", ["executive", "hr"])
      .is("revoked_at", null),
  ]);

  const recipientIds = Array.from(
    new Set([
      ...(admins ?? []).map((a) => a.id),
      ...(hrGrants ?? []).map((g) => g.profile_id),
    ])
  ).filter((id) => id !== perm.access!.userId);

  if (recipientIds.length > 0) {
    const distNote =
      v.observedDistanceMeters !== null && v.observedDistanceMeters !== undefined
        ? ` (${Math.round(v.observedDistanceMeters).toLocaleString()}m away, ±${Math.round(v.observedAccuracyMeters ?? 0)}m)`
        : "";
    await admin.from("prolx_in_app_notifications").insert(
      recipientIds.map((recipientId) => ({
        organization_id: v.orgId,
        recipient_id: recipientId,
        title: `Office GPS Review Requested: ${targetOfficeName}`,
        body: `${reporterName} reported an office location mismatch${distNote}: "${v.reason.slice(0, 120)}"`,
        category: "attendance",
        link_path: `/dashboard/workspaces/executive?org=${v.orgId}&section=organization`,
      }))
    );
  }

  revalidatePath("/dashboard/workspaces", "layout");
  return {
    success: "Office location review request sent to Administration & HR. Official office coordinates remain unchanged until verified.",
  };
}

export async function resolveOfficeLocationReviewAction(params: {
  orgId: string;
  workspace: string;
  reviewAuditId: number;
  officeId: string;
  officeName: string;
  resolutionNote: string;
}): Promise<{ success?: string; error?: string }> {
  const perm = await verifyWorkspacePermission(params.orgId, ["executive", "hr"]);
  if (!perm.authorized || !perm.access) {
    return { error: perm.error ?? "Unauthorized" };
  }

  const admin = createServiceClient();
  const { error } = await admin.from("prolx_audit_logs").insert({
    organization_id: params.orgId,
    actor_id: perm.access.userId,
    workspace: params.workspace,
    action: "office_location_review_resolved",
    resource: "office",
    resource_id: params.officeId,
    changes: {
      office_name: params.officeName,
      review_audit_id: params.reviewAuditId,
      resolution_note: params.resolutionNote.trim() || "Reviewed by administrator",
      resolved_at: new Date().toISOString(),
    },
  });

  if (error) return { error: error.message };
  revalidatePath("/dashboard/workspaces", "layout");
  return { success: "Location review report marked as resolved." };
}
