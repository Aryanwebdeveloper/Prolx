"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/../supabase/server";
import { createInvoice, updateInvoice } from "@/app/invoice-actions";
import { invoiceStatuses, isWorkspace, leadStages, projectStatuses } from "@/lib/prolx-os/workspaces";

const uuid = z.string().uuid();
const optionalUuid = uuid.nullable();
const optionalDate = z.iso.date().nullable();
const text = (length: number) => z.string().trim().min(1).max(length);
const optionalText = (length: number) => z.string().trim().max(length).nullable();
const workspace = z.string().refine(isWorkspace);

const formSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("department"), name: text(120) }),
  z.object({ intent: z.literal("employee"), profile: uuid, destination: optionalUuid, designation: optionalText(160) }),
  z.object({ intent: z.literal("grant"), profile: uuid, role: z.enum(["hr", "management", "team", "staff", "sales", "finance"]), destination: optionalUuid, expiry: optionalDate }),
  z.object({ intent: z.literal("revoke"), id: uuid }),
  z.object({ intent: z.literal("project"), name: text(160), destination: uuid, client: optionalUuid, due: optionalDate }),
  z.object({ intent: z.literal("project-status"), id: uuid, before: z.enum(projectStatuses), status: z.enum(projectStatuses) }),
  z.object({ intent: z.literal("task"), name: text(160), project: uuid, profile: uuid, due: optionalDate }),
  z.object({ intent: z.literal("task-status"), id: uuid, before: text(20), status: text(20) }),
  z.object({ intent: z.literal("lead"), name: text(160), email: z.email().max(254), source: optionalText(120) }),
  z.object({ intent: z.literal("lead-stage"), id: uuid, before: z.enum(leadStages), status: z.enum(leadStages) }),
  z.object({
    intent: z.literal("attendance"),
    id: uuid,
    status: z.enum(["check_in", "check_out", "start_break", "end_break"]),
    breakType: z.enum(["lunch", "prayer", "personal"]).nullable(),
    lat: z.coerce.number().min(-90).max(90).nullable().optional(),
    lng: z.coerce.number().min(-180).max(180).nullable().optional(),
    accuracy: z.coerce.number().min(0).max(10000).nullable().optional(),
    deviceSession: optionalText(128).optional(),
    source: optionalText(40).optional(),
  }),
  z.object({ intent: z.literal("leave-type"), name: text(80), tracks: z.enum(["true", "false"]) }),
  z.object({ intent: z.literal("leave-credit"), profile: uuid, type: uuid, hours: z.coerce.number().gt(0).lte(744) }),
  z.object({ intent: z.literal("leave-request"), type: uuid, from: z.iso.date(), to: z.iso.date(), hours: z.coerce.number().gt(0).lte(744) }),
  z.object({ intent: z.literal("leave-review"), id: uuid, status: z.enum(["approved", "rejected", "withdrawn"]) }),
  z.object({ intent: z.literal("invoice"), client: uuid, name: text(1000), quantity: z.coerce.number().gt(0), price: z.coerce.number().gte(0), tax: z.coerce.number().gte(0).lte(100), due: optionalDate }),
  z.object({ intent: z.literal("invoice-status"), id: text(180), before: z.enum(invoiceStatuses), status: z.enum(invoiceStatuses) }),

  // Extended Prolx OS intents
  z.object({ intent: z.literal("office"), name: text(120), address: optionalText(400), lat: z.coerce.number().nullable(), lng: z.coerce.number().nullable(), entryRadius: z.coerce.number().int().min(25).max(1000).default(150), exitRadius: z.coerce.number().int().min(50).max(1500).default(200) }),
  z.object({ intent: z.literal("team"), departmentId: uuid, name: text(120), lead: optionalUuid }),
  z.object({ intent: z.literal("holiday"), name: text(160), holidayType: z.enum(["public", "national", "religious", "company", "office_closure"]), from: z.iso.date(), to: optionalDate }),
  z.object({ intent: z.literal("schedule"), name: text(120), startTime: text(10), endTime: text(10), grace: z.coerce.number().int().min(0).max(120), scheduleType: z.enum(["fixed", "flexible", "remote", "shift"]) }),
  z.object({ intent: z.literal("correction-request"), date: z.iso.date(), checkIn: text(40), checkOut: optionalText(40), reason: z.string().trim().min(10, "Provide a reason of at least 10 characters.").max(1000) }),
  z.object({ intent: z.literal("correction-review"), id: uuid, status: z.enum(["approved", "rejected"]) }),
  z.object({ intent: z.literal("reconcile-legacy"), id: uuid, reconcileAction: z.enum(["set_checkout", "close_invalid"]), checkOut: optionalText(40), reason: z.string().trim().min(5).max(500) }),
  z.object({ intent: z.literal("application-stage"), id: uuid, stage: z.enum(["applied", "screening", "shortlisted", "interview", "evaluation", "offer", "hired", "rejected"]) }),
  z.object({ intent: z.literal("onboarding-item"), profile: uuid, title: text(200), category: z.enum(["account", "documents", "policy", "department", "equipment", "general"]) }),
  z.object({ intent: z.literal("onboarding-toggle"), id: uuid, completed: z.enum(["true", "false"]) }),
  z.object({ intent: z.literal("offboarding"), profile: uuid, resignDate: z.iso.date(), lastDay: z.iso.date(), notes: optionalText(2000) }),
  z.object({ intent: z.literal("asset"), tag: text(60), name: text(160), category: z.enum(["hardware", "furniture", "access_card", "software", "other"]), assignee: optionalUuid }),
  z.object({ intent: z.literal("milestone"), project: uuid, title: text(160), criteria: optionalText(1000), due: optionalDate }),
  z.object({ intent: z.literal("milestone-status"), id: uuid, status: z.enum(["pending", "in_progress", "ready_for_review", "approved", "revision_requested"]) }),
  z.object({ intent: z.literal("risk"), project: uuid, title: text(200), severity: z.enum(["low", "medium", "high", "critical"]), mitigation: optionalText(1000) }),
  z.object({ intent: z.literal("timesheet"), project: uuid, date: z.iso.date(), hours: z.coerce.number().gt(0).lte(24), billable: z.enum(["true", "false"]), description: text(500) }),
  z.object({ intent: z.literal("standup"), yesterday: text(1500), today: text(1500), blockers: optionalText(1000), needsHelp: z.enum(["true", "false"]).default("false") }),
  z.object({ intent: z.literal("performance-review"), profile: uuid, period: text(60), delivery: z.coerce.number().min(0).max(100), quality: z.coerce.number().min(0).max(100), deadline: z.coerce.number().min(0).max(100), collab: z.coerce.number().min(0).max(100), attendance: z.coerce.number().min(0).max(100), feedback: optionalText(2000) }),
  z.object({ intent: z.literal("change-request"), project: uuid, title: text(160), description: text(2000) }),
  z.object({ intent: z.literal("client-company"), name: text(160), industry: optionalText(120), country: optionalText(100), contactName: optionalText(160), contactEmail: optionalText(254) }),
  z.object({ intent: z.literal("deal"), title: text(160), company: optionalUuid, value: z.coerce.number().gte(0), currency: z.enum(["PKR", "USD", "EUR", "GBP"]), closeDate: optionalDate }),
  z.object({ intent: z.literal("deal-stage"), id: uuid, stage: z.enum(["discovery", "proposal", "negotiation", "closed_won", "closed_lost"]), departmentId: optionalUuid }),
  z.object({ intent: z.literal("payment"), invoiceId: text(180), amount: z.coerce.number().gt(0), method: z.enum(["bank_transfer", "card", "cash", "cheque", "other"]), reference: optionalText(120), paidOn: optionalDate }),
  z.object({ intent: z.literal("expense"), category: z.enum(["rent", "utilities", "internet", "salaries", "subscriptions", "hosting", "equipment", "marketing", "project", "reimbursement", "other"]), title: text(200), amount: z.coerce.number().gt(0), currency: z.enum(["PKR", "USD", "EUR", "GBP"]), rate: z.coerce.number().gt(0), date: optionalDate }),
  z.object({ intent: z.literal("payroll"), period: text(60), start: z.iso.date(), end: z.iso.date(), profile: uuid, base: z.coerce.number().gte(0), allowances: z.coerce.number().gte(0), overtime: z.coerce.number().gte(0), deductions: z.coerce.number().gte(0) }),
  z.object({ intent: z.literal("conversation"), title: text(160), kind: z.enum(["direct", "group", "department", "project", "client"]), member: optionalUuid }),
  z.object({ intent: z.literal("message"), conversationId: uuid, body: text(4000) }),
  z.object({ intent: z.literal("notification-read"), id: uuid }),
  z.object({ intent: z.literal("trigger-job"), job: z.enum(["attendance-sweep", "publish-blog", "absence-check", "leave-renewal"]) }),
  z.object({ intent: z.literal("work-location-request"), locationType: z.enum(["home", "secondary", "temporary_remote", "client_site", "field_work"]), name: text(120), address: optionalText(300), lat: z.coerce.number().nullable(), lng: z.coerce.number().nullable(), accuracy: z.coerce.number().nullable(), from: z.iso.date(), to: optionalDate, reason: z.string().trim().min(5).max(1000) }),
  z.object({ intent: z.literal("work-location-review"), id: uuid, status: z.enum(["approved", "rejected", "revoked"]), note: optionalText(500) }),
  z.object({ intent: z.literal("hr-mark-attendance"), profile: uuid, date: z.iso.date(), status: z.enum(["present", "late", "absent", "half_day"]), workMode: z.enum(["office", "wfh", "field", "remote"]), checkIn: optionalText(20), checkOut: optionalText(20), reason: z.string().trim().min(5).max(500) }),
  z.object({ intent: z.literal("attendance-policy"), commencementDate: z.iso.date(), autoAbsence: z.enum(["true", "false"]), absenceGrace: z.coerce.number().int().min(0).max(720), lateGrace: z.coerce.number().int().min(0).max(180), halfDayMinutes: z.coerce.number().int().min(60).max(720), gpsRequired: z.enum(["true", "false"]), entryRadius: z.coerce.number().int().min(25).max(1000), exitRadius: z.coerce.number().int().min(50).max(1500), lockedBefore: optionalDate }),
  z.object({
    intent: z.literal("attendance-policy-v3"),
    commencementDate: z.iso.date(),
    autoAbsence: z.enum(["true", "false"]),
    absenceGrace: z.coerce.number().int().min(0).max(720),
    lateGrace: z.coerce.number().int().min(0).max(180),
    halfDayMinutes: z.coerce.number().int().min(60).max(720),
    gpsRequired: z.enum(["true", "false"]),
    autoLocationVerification: z.enum(["true", "false"]),
    autoCheckin: z.enum(["true", "false"]),
    autoExit: z.enum(["true", "false"]),
    autoReentry: z.enum(["true", "false"]),
    autoPauseOnExit: z.enum(["true", "false"]),
    entryRadius: z.coerce.number().int().min(25).max(1000),
    exitRadius: z.coerce.number().int().min(25).max(1500),
    gpsAccuracy: z.coerce.number().int().min(5).max(500),
    entryConfirmSec: z.coerce.number().int().min(0).max(900),
    exitConfirmSec: z.coerce.number().int().min(0).max(900),
    heartbeatSec: z.coerce.number().int().min(15).max(300),
    staleSec: z.coerce.number().int().min(60).max(900),
    unverifiedSec: z.coerce.number().int().min(120).max(3600),
    monitoringStart: text(10).default("07:00"),
    monitoringEnd: text(10).default("22:00"),
    overtimeThreshold: z.coerce.number().int().min(0).max(240),
    overtimeApprovalRequired: z.enum(["true", "false"]),
    retentionDays: z.coerce.number().int().min(7).max(3650),
    lockedBefore: optionalDate,
  }),
  z.object({
    intent: z.literal("hr-reconcile-interval"),
    id: uuid,
    category: z.enum(["office_presence", "outside_office", "unverified", "remote_work", "outdoor_duty"]),
    reason: z.string().trim().min(5).max(500),
  }),
  z.object({
    intent: z.literal("hr-approve-overtime"),
    id: uuid,
    approvedMinutes: z.coerce.number().int().min(0).max(720),
    reason: z.string().trim().min(5).max(500),
  }),
  z.object({ intent: z.literal("attendance-reset"), commencementDate: z.iso.date(), preserveToday: z.enum(["true", "false"]), reason: z.string().trim().min(5).max(500) }),
]);

const contextSchema = z.object({ org: uuid, workspace, department: optionalUuid });
export type MutationState = { error?: string; success?: string };

export async function mutateWorkspace(_: MutationState, form: FormData): Promise<MutationState> {
  const context = contextSchema.safeParse({
    org: form.get("org"),
    workspace: form.get("workspace"),
    department: form.get("department") || null,
  });
  const payload = formSchema.safeParse({
    ...Object.fromEntries(form),
    destination: form.get("destination") || null,
    designation: form.get("designation") || null,
    client: form.get("client") || null,
    source: form.get("source") || null,
    expiry: form.get("expiry") || null,
    due: form.get("due") || null,
    breakType: form.get("breakType") || null,
    address: form.get("address") || null,
    lat: form.get("lat") ? form.get("lat") : null,
    lng: form.get("lng") ? form.get("lng") : null,
    lead: form.get("lead") || null,
    to: form.get("to") || null,
    checkOut: form.get("checkOut") || null,
    notes: form.get("notes") || null,
    assignee: form.get("assignee") || null,
    criteria: form.get("criteria") || null,
    mitigation: form.get("mitigation") || null,
    blockers: form.get("blockers") || null,
    feedback: form.get("feedback") || null,
    industry: form.get("industry") || null,
    country: form.get("country") || null,
    contactName: form.get("contactName") || null,
    contactEmail: form.get("contactEmail") || null,
    company: form.get("company") || null,
    closeDate: form.get("closeDate") || null,
    departmentId: form.get("departmentId") || null,
    reference: form.get("reference") || null,
    paidOn: form.get("paidOn") || null,
    date: form.get("date") || null,
    member: form.get("member") || null,
    accuracy: form.get("accuracy") ? form.get("accuracy") : null,
    reason: form.get("reason") || null,
    note: form.get("note") || null,
    checkIn: form.get("checkIn") || null,
    lockedBefore: form.get("lockedBefore") || null,
    deviceSession: form.get("deviceSession") || null,
  });

  if (!context.success || !payload.success) {
    return { error: "Check the form fields and try again." };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Your session has expired. Sign in again to continue." };

  const scope = { p_org: context.data.org, p_workspace: context.data.workspace };
  const departmentScope = { ...scope, p_department: context.data.department };
  const values = payload.data;

  const fixedWorkspaces: Record<string, string[]> = {
    department: ["executive"],
    grant: ["executive"],
    revoke: ["executive"],
    "trigger-job": ["executive"],
    attendance: ["staff"],
    "leave-request": ["staff"],
    "correction-request": ["staff"],
    timesheet: ["staff"],
    standup: ["staff"],
    "work-location-request": ["staff"],
    "work-location-review": ["executive", "hr"],
    "hr-mark-attendance": ["executive", "hr"],
    "attendance-policy": ["executive"],
    "attendance-policy-v3": ["executive"],
    "hr-reconcile-interval": ["executive", "hr"],
    "hr-approve-overtime": ["executive", "hr"],
    "attendance-reset": ["executive"],
    "change-request": ["client"],
    invoice: ["executive", "finance"],
    "invoice-status": ["executive", "finance"],
    payment: ["executive", "finance"],
    expense: ["executive", "finance"],
    payroll: ["executive", "finance"],
  };

  if (fixedWorkspaces[values.intent] && !fixedWorkspaces[values.intent].includes(scope.p_workspace)) {
    return { error: "Switch to an authorized workspace to perform this operation." };
  }

  const billingWorkspace = context.data.workspace === "finance" ? "finance" : "executive";

  const request = (() => {
    switch (values.intent) {
      case "department": return supabase.rpc("prolx_save_department", { p_org: scope.p_org, p_name: values.name });
      case "employee": return supabase.rpc("prolx_save_employee", { ...scope, p_profile: values.profile, p_department: values.destination, p_designation: values.designation });
      case "grant": return supabase.rpc("prolx_assign_role", { p_org: scope.p_org, p_profile: values.profile, p_workspace: values.role, p_department: values.destination, p_expires: values.expiry ? `${values.expiry}T00:00:00+05:00` : null });
      case "revoke": return supabase.rpc("prolx_revoke_role", { p_org: scope.p_org, p_grant: values.id });
      case "project": return supabase.rpc("prolx_create_project", { ...departmentScope, p_department: values.destination, p_client: values.client, p_name: values.name, p_due: values.due });
      case "project-status": return supabase.rpc("prolx_update_project", { ...departmentScope, p_id: values.id, p_before: values.before, p_status: values.status });
      case "task": return supabase.rpc("prolx_create_task", { ...departmentScope, p_project: values.project, p_assignee: values.profile, p_title: values.name, p_due: values.due });
      case "task-status": return supabase.rpc("prolx_update_task", { ...departmentScope, p_id: values.id, p_before: values.before, p_status: values.status });
      case "lead": return supabase.rpc("prolx_save_lead", { ...scope, p_id: null, p_name: values.name, p_email: values.email, p_source: values.source, p_before: null, p_stage: null });
      case "lead-stage": return supabase.rpc("prolx_save_lead", { ...scope, p_id: values.id, p_name: null, p_email: null, p_source: null, p_before: values.before, p_stage: values.status });
      case "attendance": return supabase.rpc("prolx_record_attendance_v3", {
        p_org: scope.p_org,
        p_event: values.id,
        p_type: values.status,
        p_break: values.breakType,
        p_lat: values.lat ?? null,
        p_lng: values.lng ?? null,
        p_accuracy: values.accuracy ?? null,
        p_device_session: values.deviceSession ?? null,
        p_source: values.source ?? "manual",
      });
      case "leave-type": return supabase.rpc("prolx_create_leave_type", { ...scope, p_name: values.name, p_tracks: values.tracks === "true" });
      case "leave-credit": return supabase.rpc("prolx_credit_leave", { ...scope, p_employee: values.profile, p_type: values.type, p_hours: values.hours });
      case "leave-request": return supabase.rpc("prolx_request_leave", { p_org: scope.p_org, p_type: values.type, p_from: values.from, p_to: values.to, p_hours: values.hours });
      case "leave-review": return supabase.rpc("prolx_review_leave", { ...scope, p_id: values.id, p_outcome: values.status });
      case "invoice": return createInvoice({ client_id: values.client, due_date: values.due ?? undefined, tax_rate: values.tax, items: [{ description: values.name, quantity: values.quantity, unit_price: values.price }] }, billingWorkspace);
      case "invoice-status": return updateInvoice(values.id, { status: values.status, before: values.before }, billingWorkspace);

      // Extended Prolx OS RPCs
      case "office": return supabase.rpc("prolx_save_office", { ...scope, p_name: values.name, p_address: values.address, p_lat: values.lat, p_lng: values.lng, p_entry_radius: values.entryRadius, p_exit_radius: values.exitRadius });
      case "team": return supabase.rpc("prolx_save_team", { ...scope, p_department: values.departmentId, p_name: values.name, p_lead: values.lead });
      case "holiday": return supabase.rpc("prolx_save_holiday", { ...scope, p_title: values.name, p_type: values.holidayType, p_starts: values.from, p_ends: values.to ?? values.from, p_half: false, p_paid: true });
      case "schedule": return supabase.rpc("prolx_save_work_schedule", { ...scope, p_name: values.name, p_days: [1, 2, 3, 4, 5], p_start: values.startTime, p_end: values.endTime, p_grace: values.grace, p_type: values.scheduleType });
      case "correction-request": return supabase.rpc("prolx_request_attendance_correction", { p_org: scope.p_org, p_date: values.date, p_check_in: `${values.date}T${values.checkIn}:00+05:00`, p_check_out: values.checkOut ? `${values.date}T${values.checkOut}:00+05:00` : null, p_reason: values.reason });
      case "correction-review": return supabase.rpc("prolx_review_attendance_correction", { ...scope, p_id: values.id, p_status: values.status, p_note: null });
      case "reconcile-legacy": return supabase.rpc("prolx_reconcile_legacy_attendance", { ...scope, p_attendance_id: values.id, p_action: values.reconcileAction, p_check_out: values.checkOut || null, p_reason: values.reason });
      case "application-stage": return supabase.rpc("prolx_update_application", { ...scope, p_id: values.id, p_stage: values.stage, p_notes: null });
      case "onboarding-item": return supabase.rpc("prolx_save_onboarding_item", { ...scope, p_profile: values.profile, p_title: values.title, p_category: values.category });
      case "onboarding-toggle": return supabase.rpc("prolx_toggle_onboarding_item", { ...scope, p_id: values.id, p_completed: values.completed === "true" });
      case "offboarding": return supabase.rpc("prolx_save_offboarding", { ...scope, p_profile: values.profile, p_resign: values.resignDate, p_last_day: values.lastDay, p_notes: values.notes });
      case "asset": return supabase.rpc("prolx_save_asset", { ...scope, p_tag: values.tag, p_name: values.name, p_category: values.category, p_assignee: values.assignee });
      case "milestone": return supabase.rpc("prolx_save_milestone", { ...departmentScope, p_project: values.project, p_title: values.title, p_criteria: values.criteria, p_due: values.due });
      case "milestone-status": return supabase.rpc("prolx_update_milestone", { ...departmentScope, p_id: values.id, p_status: values.status });
      case "risk": return supabase.rpc("prolx_save_risk", { ...departmentScope, p_project: values.project, p_title: values.title, p_severity: values.severity, p_mitigation: values.mitigation });
      case "timesheet": return supabase.rpc("prolx_save_timesheet", { p_org: scope.p_org, p_project: values.project, p_date: values.date, p_hours: values.hours, p_billable: values.billable === "true", p_desc: values.description });
      case "standup": return supabase.rpc("prolx_save_standup", { p_org: scope.p_org, p_yesterday: values.yesterday, p_today: values.today, p_blockers: values.blockers, p_help: values.needsHelp === "true" });
      case "performance-review": return supabase.rpc("prolx_save_performance_review", { ...departmentScope, p_profile: values.profile, p_period: values.period, p_delivery: values.delivery, p_quality: values.quality, p_deadline: values.deadline, p_collab: values.collab, p_attendance: values.attendance, p_feedback: values.feedback });
      case "change-request": return supabase.rpc("prolx_save_change_request", { p_org: scope.p_org, p_project: values.project, p_title: values.title, p_desc: values.description });
      case "client-company": return supabase.rpc("prolx_save_client_company", { ...scope, p_name: values.name, p_industry: values.industry, p_country: values.country, p_contact_name: values.contactName, p_contact_email: values.contactEmail });
      case "deal": return supabase.rpc("prolx_save_deal", { ...scope, p_title: values.title, p_company: values.company, p_value: values.value, p_currency: values.currency, p_close: values.closeDate });
      case "deal-stage": return supabase.rpc("prolx_update_deal_stage", { ...scope, p_id: values.id, p_stage: values.stage, p_department: values.departmentId });
      case "payment": return supabase.rpc("prolx_record_payment", { ...scope, p_invoice: values.invoiceId, p_amount: values.amount, p_method: values.method, p_ref: values.reference, p_date: values.paidOn });
      case "expense": return supabase.rpc("prolx_save_expense", { ...scope, p_category: values.category, p_title: values.title, p_amount: values.amount, p_currency: values.currency, p_rate: values.rate, p_date: values.date });
      case "payroll": return supabase.rpc("prolx_create_payroll_entry", { ...scope, p_period: values.period, p_start: values.start, p_end: values.end, p_profile: values.profile, p_base: values.base, p_allowances: values.allowances, p_overtime: values.overtime, p_deductions: values.deductions });
      case "conversation": return supabase.rpc("prolx_create_conversation", { ...scope, p_title: values.title, p_kind: values.kind, p_member: values.member });
      case "message": return supabase.rpc("prolx_send_message", { p_org: scope.p_org, p_conversation: values.conversationId, p_body: values.body });
      case "notification-read": return supabase.rpc("prolx_mark_notification_read", { p_id: values.id });
      case "trigger-job":
        if (values.job === "leave-renewal") {
          return supabase.rpc("prolx_run_leave_allocation_and_renewal", {
            p_org: scope.p_org,
            p_workspace: scope.p_workspace,
            p_as_of: null,
            p_dry_run: false,
          });
        }
        return supabase.rpc("prolx_trigger_job", { p_org: scope.p_org, p_job: values.job });
      case "work-location-request": return supabase.rpc("prolx_request_work_location", { p_org: scope.p_org, p_type: values.locationType, p_name: values.name, p_address: values.address, p_lat: values.lat, p_lng: values.lng, p_accuracy: values.accuracy, p_starts: values.from, p_ends: values.to, p_reason: values.reason });
      case "work-location-review": return supabase.rpc("prolx_review_work_location_request", { ...scope, p_id: values.id, p_status: values.status, p_note: values.note });
      case "hr-mark-attendance": return supabase.rpc("prolx_hr_mark_attendance", { ...scope, p_profile: values.profile, p_date: values.date, p_status: values.status, p_check_in: values.checkIn, p_check_out: values.checkOut, p_work_mode: values.workMode, p_reason: values.reason });
      case "attendance-policy": return supabase.rpc("prolx_update_attendance_policy", { p_org: scope.p_org, p_commencement_date: values.commencementDate, p_auto_absence: values.autoAbsence === "true", p_absence_grace: values.absenceGrace, p_late_grace: values.lateGrace, p_half_day_minutes: values.halfDayMinutes, p_gps_required: values.gpsRequired === "true", p_entry_radius: values.entryRadius, p_exit_radius: values.exitRadius, p_locked_before: values.lockedBefore });
      case "attendance-policy-v3": return supabase.rpc("prolx_update_attendance_policy_v3", {
        p_org: scope.p_org,
        p_commencement_date: values.commencementDate,
        p_auto_absence: values.autoAbsence === "true",
        p_absence_grace: values.absenceGrace,
        p_late_grace: values.lateGrace,
        p_half_day_minutes: values.halfDayMinutes,
        p_gps_required: values.gpsRequired === "true",
        p_auto_location_verification: values.autoLocationVerification === "true",
        p_auto_checkin: values.autoCheckin === "true",
        p_auto_exit: values.autoExit === "true",
        p_auto_reentry: values.autoReentry === "true",
        p_auto_pause_on_exit: values.autoPauseOnExit === "true",
        p_entry_radius: values.entryRadius,
        p_exit_radius: values.exitRadius,
        p_gps_accuracy: values.gpsAccuracy,
        p_entry_confirm_sec: values.entryConfirmSec,
        p_exit_confirm_sec: values.exitConfirmSec,
        p_heartbeat_sec: values.heartbeatSec,
        p_stale_sec: values.staleSec,
        p_unverified_sec: values.unverifiedSec,
        p_monitoring_start: values.monitoringStart,
        p_monitoring_end: values.monitoringEnd,
        p_overtime_threshold: values.overtimeThreshold,
        p_overtime_approval_required: values.overtimeApprovalRequired === "true",
        p_retention_days: values.retentionDays,
        p_locked_before: values.lockedBefore,
      });
      case "hr-reconcile-interval": return supabase.rpc("prolx_hr_reconcile_interval", { ...scope, p_interval_id: values.id, p_new_category: values.category, p_reason: values.reason });
      case "hr-approve-overtime": return supabase.rpc("prolx_hr_approve_overtime", { ...scope, p_attendance_id: values.id, p_approved_minutes: values.approvedMinutes, p_reason: values.reason });
      case "attendance-reset": return supabase.rpc("prolx_execute_attendance_reset", { p_org: scope.p_org, p_commencement_date: values.commencementDate, p_preserve_today: values.preserveToday === "true", p_reason: values.reason });
    }
  })();

  const { error } = await request;
  if (error) {
    if (error.code === "42501") return { error: "You do not have access to perform this operation." };
    if (error.code === "22023") return { error: error.message };
    if (error.code === "23505") return { error: "A matching record already exists. Refresh the page and review it." };
    if (["23514", "23502", "23503", "22P02"].includes(error.code)) return { error: "Review the selected fields and their relationships." };
    return { error: "The operation could not be saved. Try again shortly." };
  }

  revalidatePath("/dashboard/workspaces", "layout");
  return { success: "Saved." };
}
