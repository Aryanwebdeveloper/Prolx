"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "../../../../supabase/server";

const uuid = z.string().uuid();

const requestLeaveSchema = z.object({
  orgId: uuid,
  leaveTypeId: uuid,
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mode: z.enum(["full_day", "half_day", "hourly"]),
  halfPeriod: z.enum(["morning", "afternoon"]).optional().default("morning"),
  startTime: z.string().optional().nullable(),
  endTime: z.string().optional().nullable(),
  reason: z.string().trim().max(2000).optional().default(""),
  attachmentUrl: z.string().trim().max(500).optional().default(""),
  handoverNotes: z.string().trim().max(1500).optional().default(""),
  emergencyContact: z.string().trim().max(200).optional().default(""),
  isMedical: z.boolean().optional().default(false),
});

export async function submitLeaveRequestV2(input: z.infer<typeof requestLeaveSchema>) {
  const parsed = requestLeaveSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || "Invalid leave request details." };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const d = parsed.data;
  if (d.to < d.from) {
    return { ok: false, error: "End date cannot precede start date." };
  }

  const { data, error } = await supabase.rpc("prolx_request_leave_v2", {
    p_org: d.orgId,
    p_type: d.leaveTypeId,
    p_from: d.from,
    p_to: d.to,
    p_mode: d.mode,
    p_half_period: d.halfPeriod,
    p_start_time: d.mode === "hourly" && d.startTime ? d.startTime : null,
    p_end_time: d.mode === "hourly" && d.endTime ? d.endTime : null,
    p_reason: d.reason.trim() || "Leave request",
    p_attachment_url: d.attachmentUrl || null,
    p_handover_notes: d.handoverNotes || null,
    p_emergency_contact: d.emergencyContact || null,
    p_is_medical: d.isMedical,
  });

  if (error) {
    return { ok: false, error: error.message || "Leave request could not be submitted." };
  }

  revalidatePath("/dashboard/workspaces");
  return { ok: true, requestId: data as string };
}

export async function reviewLeaveRequestV2(input: {
  orgId: string;
  workspace: string;
  requestId: string;
  action:
    | "manager_approve"
    | "manager_reject"
    | "hr_approve"
    | "hr_reject"
    | "request_clarification"
    | "withdraw"
    | "request_cancellation"
    | "approve_cancellation"
    | "hr_cancel_approved";
  note?: string;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { error } = await supabase.rpc("prolx_review_leave_v2", {
    p_org: input.orgId,
    p_workspace: input.workspace,
    p_id: input.requestId,
    p_action: input.action,
    p_note: input.note?.trim() || null,
  });

  if (error) {
    return { ok: false, error: error.message || "Leave review action failed." };
  }

  revalidatePath("/dashboard/workspaces");
  return { ok: true };
}

export async function saveLeaveTypeV2(input: {
  orgId: string;
  workspace: string;
  id?: string | null;
  payload: Record<string, unknown>;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { data, error } = await supabase.rpc("prolx_save_leave_type_v2", {
    p_org: input.orgId,
    p_workspace: input.workspace,
    p_id: input.id || null,
    p_payload: input.payload,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true, id: data as string };
}

export async function saveLeavePolicyV2(input: {
  orgId: string;
  workspace: string;
  id?: string | null;
  payload: Record<string, unknown>;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { data, error } = await supabase.rpc("prolx_save_leave_policy", {
    p_org: input.orgId,
    p_workspace: input.workspace,
    p_id: input.id || null,
    p_payload: input.payload,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true, id: data as string };
}

export async function assignLeavePolicyV2(input: {
  orgId: string;
  workspace: string;
  profileId: string;
  policyId: string;
  effectiveFrom?: string;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { data, error } = await supabase.rpc("prolx_assign_leave_policy", {
    p_org: input.orgId,
    p_workspace: input.workspace,
    p_profile: input.profileId,
    p_policy_id: input.policyId,
    p_effective_from: input.effectiveFrom || new Date().toISOString().slice(0, 10),
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true, id: data as string };
}

export async function allocateLeaveV2(input: {
  orgId: string;
  workspace: string;
  profileId: string;
  leaveTypeId: string;
  year: number;
  minutes: number;
  kind: "annual" | "initial" | "accrual" | "carry_forward" | "compensatory" | "adjustment";
  reason: string;
  expiresOn?: string | null;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { data, error } = await supabase.rpc("prolx_allocate_leave_v2", {
    p_org: input.orgId,
    p_workspace: input.workspace,
    p_profile: input.profileId,
    p_type: input.leaveTypeId,
    p_year: input.year,
    p_minutes: Math.round(input.minutes),
    p_kind: input.kind,
    p_reason: input.reason.trim(),
    p_expires_on: input.expiresOn || null,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true, id: data as string };
}

export async function bulkAllocateLeaveV2(input: {
  orgId: string;
  workspace: string;
  profileIds: string[];
  leaveTypeId: string;
  year: number;
  minutes: number;
  kind: "annual" | "initial" | "accrual" | "carry_forward" | "compensatory" | "adjustment";
  reason: string;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { data, error } = await supabase.rpc("prolx_bulk_allocate_leave_v2", {
    p_org: input.orgId,
    p_workspace: input.workspace,
    p_profiles: input.profileIds,
    p_type: input.leaveTypeId,
    p_year: input.year,
    p_minutes: Math.round(input.minutes),
    p_kind: input.kind,
    p_reason: input.reason.trim(),
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true, result: data as { batch_id: string; allocated: number; skipped: number } };
}

export async function recordHrManualLeave(input: {
  orgId: string;
  workspace: string;
  profileId: string;
  leaveTypeId: string;
  from: string;
  to: string;
  mode: "full_day" | "half_day";
  reason: string;
  deductBalance: boolean;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { data, error } = await supabase.rpc("prolx_hr_manual_leave", {
    p_org: input.orgId,
    p_workspace: input.workspace,
    p_profile: input.profileId,
    p_type: input.leaveTypeId,
    p_from: input.from,
    p_to: input.to,
    p_mode: input.mode,
    p_reason: input.reason.trim(),
    p_deduct_balance: input.deductBalance,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true, id: data as string };
}

export async function runLeaveAllocationNowAction(input: {
  orgId: string;
  workspace: string;
  dryRun?: boolean;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { data, error } = await supabase.rpc("prolx_run_leave_allocation_and_renewal", {
    p_org: input.orgId,
    p_workspace: input.workspace,
    p_as_of: null,
    p_dry_run: Boolean(input.dryRun),
  });

  if (error) return { ok: false, error: error.message };
  if (!input.dryRun) revalidatePath("/dashboard/workspaces");
  return { ok: true, result: data };
}

export async function toggleDefaultAutoAllocationAction(input: {
  orgId: string;
  workspace: string;
  policyId: string;
  enabled: boolean;
  notifyOnRenewal?: boolean;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { data: can } = await supabase.rpc("prolx_can", {
    p_workspace: input.workspace,
    p_org: input.orgId,
    p_department: null,
  });
  if (!can || !["hr", "executive"].includes(input.workspace)) {
    return { ok: false, error: "Permission denied." };
  }

  const { error } = await supabase
    .from("leave_policies")
    .update({
      auto_allocate_enabled: input.enabled,
      ...(typeof input.notifyOnRenewal === "boolean" ? { notify_on_renewal: input.notifyOnRenewal } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.policyId)
    .eq("organization_id", input.orgId);

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true };
}

