"use server";

import { createHash } from "crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "../../supabase/server";
import { createServiceClient } from "@/lib/prolx-os/supabase-admin";
import { verifyWorkspacePermission, resolveCurrentUserAccess } from "@/lib/prolx-os/workspace-permissions";
import { type Workspace } from "@/lib/prolx-os/workspaces";
import {
  isPdfMagicBytes,
  normalizeStage,
  normalizeWhatsAppPhone,
  RECRUITMENT_STAGES,
  validateSafeHttpUrl,
} from "@/lib/prolx-os/recruitment";
import {
  resolveJobFormConfig,
  validateApplicationAnswers,
  validateFormConfig,
  type ApplicationFormConfig,
} from "@/lib/prolx-os/application-form";
import { sendRecruitmentEmail } from "@/lib/email";

const recentAppSubmissions = new Map<string, number[]>();
const APP_RATE_WINDOW_MS = 10 * 60 * 1000;
const APP_RATE_LIMIT_MAX = 8;

function isAppRateLimited(key: string): boolean {
  const now = Date.now();
  const entries = (recentAppSubmissions.get(key) || []).filter(
    (ts) => now - ts < APP_RATE_WINDOW_MS
  );
  if (entries.length >= APP_RATE_LIMIT_MAX) {
    recentAppSubmissions.set(key, entries);
    return true;
  }
  entries.push(now);
  recentAppSubmissions.set(key, entries);
  return false;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function revalidateRecruitmentPaths(jobId?: string | null) {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/workspaces", "layout");
  revalidatePath("/careers");
  if (jobId) revalidatePath(`/careers/${jobId}`);
}

export type SubmitApplicationResult = {
  ok: boolean;
  applicationId?: string;
  receiptCode?: string;
  replayed?: boolean;
  notice?: string;
  error?: string;
  code?: string;
  fieldErrors?: Record<string, string>;
  latestFormConfig?: ApplicationFormConfig;
  latestFormVersion?: number;
};

/**
 * Dedicated V5.1 Dynamic Career Application Submission Action.
 * - Resolves vacancy, tenant, status, deadline, and active form revision server-side
 * - Validates allowlisted answers (rejecting unknown/hidden fields, preserving false/0, allowing nullable name/email/phone)
 * - Detects stale form version while preserving compatible answers
 * - Uploads private PDFs with magic-bytes check and orphan cleanup
 * - Sends applicant acknowledgement email ONLY when an actual email was provided
 */
export async function submitCareerApplicationAction(
  formData: FormData
): Promise<SubmitApplicationResult> {
  const honeypot = String(formData.get("company_website") || "").trim();
  if (honeypot.length > 0) {
    return { ok: false, error: "Please leave the website field empty.", code: "SPAM" };
  }

  const jobId = String(formData.get("jobId") || "").trim();
  const countryCode = String(formData.get("countryCode") || "+92").trim();
  const idempotencyKey = String(formData.get("idempotencyKey") || "").trim().slice(0, 128);
  const expectedVersionRaw = formData.get("expectedFormVersion");
  const expectedFormVersion =
    expectedVersionRaw !== null && /^\d+$/.test(String(expectedVersionRaw))
      ? Number(expectedVersionRaw)
      : null;

  if (!UUID_RE.test(jobId)) {
    return { ok: false, error: "This position link is invalid.", code: "INVALID_JOB" };
  }

  const admin = createServiceClient();

  // Fetch vacancy + active form config server-side
  const { data: jobRow, error: jobErr } = await admin
    .from("career_jobs")
    .select("id, organization_id, title, status, archived_at, application_deadline, application_form_config, application_form_version")
    .eq("id", jobId)
    .maybeSingle();

  if (jobErr || !jobRow) {
    return { ok: false, error: "This position could not be found.", code: "JOB_NOT_FOUND" };
  }
  if (jobRow.archived_at || jobRow.status !== "Open") {
    return { ok: false, error: "This position is no longer accepting applications.", code: "JOB_CLOSED" };
  }
  if (jobRow.application_deadline && Date.parse(jobRow.application_deadline) <= Date.now()) {
    return { ok: false, error: "The application deadline for this position has passed.", code: "JOB_EXPIRED" };
  }

  const { config: activeConfig } = resolveJobFormConfig(jobRow.application_form_config);
  const currentVersion = Number(jobRow.application_form_version || 1);

  if (expectedFormVersion !== null && expectedFormVersion !== currentVersion) {
    return {
      ok: false,
      code: "FORM_VERSION_CHANGED",
      error: "The application form changed while you were filling it out. Please review and resubmit.",
      latestFormConfig: activeConfig,
      latestFormVersion: currentVersion,
    };
  }

  // Parse answers payload (supports both V5.1 answersJson and legacy flat fields)
  let rawAnswers: Record<string, unknown> = {};
  const answersJsonStr = formData.get("answersJson");
  if (typeof answersJsonStr === "string" && answersJsonStr.trim()) {
    try {
      const parsed = JSON.parse(answersJsonStr);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        rawAnswers = parsed as Record<string, unknown>;
      }
    } catch {
      return { ok: false, error: "Invalid application payload.", code: "VALIDATION" };
    }
  } else {
    // Legacy flat form fallback
    const map: Record<string, string> = {
      std_full_name: String(formData.get("name") || "").trim(),
      std_email: String(formData.get("email") || "").trim(),
      std_phone: String(formData.get("phone") || "").trim(),
      std_portfolio: String(formData.get("portfolio") || "").trim(),
      std_motivation: String(formData.get("motivation") || "").trim(),
    };
    for (const [k, v] of Object.entries(map)) {
      if (v) rawAnswers[k] = v;
    }
  }

  // Rate limit by client IP or email/job
  try {
    const reqHeaders = await headers();
    const clientKey =
      reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      reqHeaders.get("x-real-ip") ||
      `${jobId}:${String(rawAnswers.std_email || "anon")}`;
    if (isAppRateLimited(clientKey)) {
      return {
        ok: false,
        error: "Too many submissions in a short period. Please wait a few minutes and try again.",
        code: "RATE_LIMIT",
      };
    }
  } catch {
    // Ignore header fallback
  }

  // Validate & upload private PDF files for visible file fields
  const uploadedPaths: string[] = [];
  const fileMetaByFieldId: Record<string, { filename: string; path: string; mime: string; size: number } | null> = {};
  const cleanupOrphans = async () => {
    if (uploadedPaths.length > 0) {
      try {
        await admin.storage.from("recruitment-cvs").remove(uploadedPaths);
      } catch {}
    }
  };

  for (const field of activeConfig.fields) {
    if (field.archived || field.state === "hidden" || field.type !== "file") continue;
    const entry = formData.get(`file_${field.id}`) || (field.key === "cv" ? formData.get("cv") : null);
    if (entry && typeof entry === "object" && "arrayBuffer" in entry && entry.size > 0) {
      const file = entry as File;
      if (file.size > 5 * 1024 * 1024) {
        await cleanupOrphans();
        return {
          ok: false,
          error: `${field.label} must be 5 MB or smaller.`,
          fieldErrors: { [field.id]: "File must be 5 MB or smaller." },
          code: "CV_TOO_LARGE",
        };
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!isPdfMagicBytes(bytes)) {
        await cleanupOrphans();
        return {
          ok: false,
          error: `${field.label} must be a valid PDF document.`,
          fieldErrors: { [field.id]: "Must be a valid PDF document." },
          code: "CV_INVALID_SIGNATURE",
        };
      }
      const safeName = (file.name || "document.pdf").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
      const storagePath = `${jobId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;
      const uploadRes = await admin.storage.from("recruitment-cvs").upload(storagePath, bytes, {
        contentType: "application/pdf",
        upsert: false,
      });
      if (uploadRes.error) {
        await cleanupOrphans();
        return {
          ok: false,
          error: "We could not upload your file right now. Your answers are preserved—please retry.",
          code: "CV_UPLOAD_FAILED",
        };
      }
      uploadedPaths.push(storagePath);
      fileMetaByFieldId[field.id] = {
        filename: safeName,
        path: storagePath,
        mime: "application/pdf",
        size: file.size,
      };
    } else {
      fileMetaByFieldId[field.id] = null;
    }
  }

  // Server-side allowlisted validation against active form schema
  const validated = validateApplicationAnswers(activeConfig, rawAnswers, {
    countryCode,
    fileMetaByFieldId,
  });
  if (!validated.ok) {
    await cleanupOrphans();
    return {
      ok: false,
      error: validated.formError || "Please check the highlighted fields and try again.",
      fieldErrors: validated.fieldErrors,
      code: "VALIDATION",
    };
  }

  const cvMeta = fileMetaByFieldId["std_cv"] || Object.values(fileMetaByFieldId).find(Boolean) || null;
  const payloadHash = createHash("sha256")
    .update(JSON.stringify({ jobId, answers: validated.answersJson, cv: cvMeta?.filename || null }))
    .digest("hex");

  const commPref =
    validated.canonical.email && validated.canonical.phoneE164
      ? "either"
      : validated.canonical.phoneE164
        ? "whatsapp"
        : "email";

  const supabase = await createClient();
  const rpcRes = await supabase.rpc("prolx_submit_career_application_v51", {
    p_job_id: jobId,
    p_name: validated.canonical.name,
    p_email: validated.canonical.email,
    p_phone_raw: validated.canonical.phoneRaw,
    p_phone_e164: validated.canonical.phoneE164,
    p_portfolio: validated.canonical.portfolio,
    p_motivation: validated.canonical.motivation,
    p_comm_pref: commPref,
    p_whatsapp_opt_in: Boolean(validated.canonical.phoneE164),
    p_email_opt_in: Boolean(validated.canonical.email),
    p_cv_path: cvMeta?.path || null,
    p_cv_filename: cvMeta?.filename || null,
    p_cv_mime: cvMeta?.mime || null,
    p_cv_size: cvMeta?.size || null,
    p_idempotency_key: idempotencyKey || null,
    p_payload_hash: payloadHash,
    p_source: "careers_web",
    p_expected_form_version: currentVersion,
    p_answers_json: validated.answersJson,
    p_answers_snapshot: validated.answersSnapshot,
  });

  if (rpcRes.error || !rpcRes.data) {
    await cleanupOrphans();
    const msg = rpcRes.error?.message || "";
    if (msg.includes("FORM_VERSION_CHANGED")) {
      return {
        ok: false,
        code: "FORM_VERSION_CHANGED",
        error: "This application form was updated while you were filling it out. Please review and resubmit.",
        latestFormConfig: activeConfig,
        latestFormVersion: currentVersion,
      };
    }
    if (msg.includes("JOB_CLOSED") || msg.includes("JOB_EXPIRED")) {
      return { ok: false, error: "This position is no longer accepting applications.", code: "JOB_CLOSED" };
    }
    if (msg.includes("JOB_NOT_FOUND")) {
      return { ok: false, error: "This position could not be found.", code: "JOB_NOT_FOUND" };
    }
    if (msg.includes("DUPLICATE_APPLICATION") || rpcRes.error?.code === "23505") {
      return {
        ok: false,
        error: "An active application for this position has already been recorded.",
        code: "DUPLICATE_APPLICATION",
      };
    }
    return {
      ok: false,
      error: "Unable to save your application right now. Your answers are preserved—please click Retry.",
      code: rpcRes.error?.code || "PERSIST_FAILED",
    };
  }

  const committed = rpcRes.data as {
    application_id: string;
    receipt_code: string;
    organization_id: string;
    job_id: string;
    job_title: string;
    has_email?: boolean;
    replayed: boolean;
  };

  if (!committed.application_id || !committed.receipt_code) {
    await cleanupOrphans();
    return {
      ok: false,
      error: "Application confirmation could not be verified. Please retry.",
      code: "UNCONFIRMED_COMMIT",
    };
  }

  revalidateRecruitmentPaths(jobId);

  // Dispatch emails ONLY on fresh commit; applicant acknowledgement ONLY when email was actually supplied!
  let notice = "";
  if (!committed.replayed) {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://prolx.cloud").replace(/\/$/, "");
    const hrRecipient = (process.env.ADMIN_NOTIFICATION_EMAIL || "prolxcontact@gmail.com").trim();
    const privateReviewUrl = `${siteUrl}/dashboard/workspaces/executive?org=${committed.organization_id}&section=recruitment&tab=applications&app=${committed.application_id}`;
    const displayLabel = validated.canonical.name || committed.receipt_code;

    const hrPromise = sendRecruitmentEmail({
      to: hrRecipient,
      subject: `[PROLX] New Application — ${committed.job_title}`,
      badge: "Hiring Alert",
      body: `A new application has been received for ${committed.job_title}.\n\nApplicant: ${displayLabel}\nReference ID: ${committed.receipt_code}\n\nOpen the private recruitment workspace to review all submitted answers.`,
      ctaLabel: "Open Application in Dashboard",
      ctaUrl: privateReviewUrl,
    });

    const ackPromise = validated.canonical.email
      ? sendRecruitmentEmail({
          to: validated.canonical.email,
          subject: `Application Received — ${committed.job_title} | PROLX`,
          badge: "Application Received",
          body: `Hi ${validated.canonical.name || "there"},\n\nThank you for applying for ${committed.job_title} at PROLX LTD.\n\nReference ID: ${committed.receipt_code}\n\nOur hiring team reviews every application manually.`,
        })
      : Promise.resolve(null);

    const [ackRes, hrRes] = await Promise.all([ackPromise, hrPromise]);

    const updates = [
      admin
        .from("recruitment_communications")
        .update({
          recipient: hrRecipient,
          status: hrRes.ok ? "accepted" : "failed",
          provider_message_id: hrRes.id || null,
          error_detail: hrRes.ok ? null : (hrRes.error || "Email provider unavailable").slice(0, 500),
          updated_at: new Date().toISOString(),
        })
        .eq("organization_id", committed.organization_id)
        .eq("idempotency_key", `hr-alert:${committed.application_id}`),
    ];

    if (ackRes) {
      updates.push(
        admin
          .from("recruitment_communications")
          .update({
            status: ackRes.ok ? "accepted" : "failed",
            provider_message_id: ackRes.id || null,
            error_detail: ackRes.ok ? null : (ackRes.error || "Email provider unavailable").slice(0, 500),
            updated_at: new Date().toISOString(),
          })
          .eq("organization_id", committed.organization_id)
          .eq("idempotency_key", `ack:${committed.application_id}`)
      );
      if (!ackRes.ok) {
        notice =
          "Your application is safely saved. Confirmation email delivery is currently delayed, so please keep your Reference ID above.";
      }
    }
    await Promise.all(updates);
  }

  return {
    ok: true,
    applicationId: committed.application_id,
    receiptCode: committed.receipt_code,
    replayed: committed.replayed,
    notice,
  };
}

// ============================================================================
// Dashboard Recruitment Workspace Actions (Executive, HR, Assigned Interviewers)
// ============================================================================

export type RecruitmentFilterParams = {
  job?: string;
  stage?: string;
  type?: string;
  q?: string;
  reviewer?: string;
  rating?: string;
  range?: string;
  page?: number;
};

export async function getRecruitmentWorkspaceBundleAction(
  orgId: string,
  workspace: Workspace,
  filters: RecruitmentFilterParams = {}
) {
  const access = await resolveCurrentUserAccess();
  if (!access || !access.profile || access.profile.status !== "active") {
    return { error: "Session expired. Please sign in again.", code: "UNAUTHENTICATED", data: null };
  }

  const hasOrgGrant = access.grants.some(
    (g) => g.organization_id === orgId && (g.workspace === "executive" || g.workspace === "hr")
  );
  const admin = createServiceClient();

  // Check if user is an assigned interviewer for any applications in this org
  let assignedAppIds: string[] | null = null;
  if (!hasOrgGrant) {
    const { data: assignments } = await admin
      .from("recruitment_interviewers")
      .select("application_id")
      .eq("organization_id", orgId)
      .eq("profile_id", access.userId);
    assignedAppIds = (assignments ?? []).map((a) => a.application_id);
    if (assignedAppIds.length === 0) {
      return {
        error: "You do not have permission to view recruitment records for this organization.",
        code: "FORBIDDEN",
        data: null,
      };
    }
  }

  const isExecutive = access.grants.some(
    (g) => g.organization_id === orgId && g.workspace === "executive"
  );

  // Fetch core org datasets in parallel
  const [orgRes, jobsRes, appsRes, interviewsRes, employeesRes, legacyContactsRes] =
    await Promise.all([
      admin.from("organizations").select("id, name, slug, timezone").eq("id", orgId).maybeSingle(),
      admin
        .from("career_jobs")
        .select("*")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false }),
      assignedAppIds
        ? admin
            .from("recruitment_applications")
            .select("*")
            .eq("organization_id", orgId)
            .in("id", assignedAppIds)
            .order("created_at", { ascending: false })
        : admin
            .from("recruitment_applications")
            .select("*")
            .eq("organization_id", orgId)
            .order("created_at", { ascending: false }),
      admin
        .from("recruitment_interviews")
        .select("*")
        .eq("organization_id", orgId)
        .order("scheduled_start", { ascending: true }),
      admin
        .from("employees")
        .select("profile_id, designation, profiles(id, full_name, email, role, status)")
        .eq("organization_id", orgId),
      isExecutive
        ? admin
            .from("contacts")
            .select("id, name, email, phone, service, message, status, created_at")
            .ilike("service", "Application%")
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
    ]);

  // Fallback for pre-V4 schema where career_jobs has no organization_id column yet
  let jobs = jobsRes.data ?? [];
  if (jobsRes.error && jobsRes.error.message.includes("organization_id")) {
    const fallbackJobs = await admin
      .from("career_jobs")
      .select("*")
      .order("created_at", { ascending: false });
    jobs = fallbackJobs.data ?? [];
  }

  const allApps = appsRes.data ?? [];
  const allInterviews = interviewsRes.error ? [] : (interviewsRes.data ?? []);
  const timezone = orgRes.data?.timezone || "Asia/Karachi";

  const jobById = new Map<string, any>(jobs.map((j) => [j.id, j]));
  const interviewers = (employeesRes.data ?? [])
    .map((e: any) => {
      const p = Array.isArray(e.profiles) ? e.profiles[0] : e.profiles;
      return p && p.status === "active"
        ? { id: p.id as string, name: (p.full_name || p.email || "Team Member") as string, email: p.email as string }
        : null;
    })
    .filter((x): x is { id: string; name: string; email: string } => Boolean(x));
  const reviewerNameById = new Map(interviewers.map((p) => [p.id, p.name]));

  // Count applications per job (even closed/archived)
  const countsByJob = new Map<string, { total: number; newCount: number; shortlisted: number; hired: number }>();
  for (const app of allApps) {
    if (!app.job_id) continue;
    const entry = countsByJob.get(app.job_id) ?? { total: 0, newCount: 0, shortlisted: 0, hired: 0 };
    entry.total += 1;
    const st = normalizeStage(app.stage);
    if (st === "new") entry.newCount += 1;
    if (st === "shortlisted") entry.shortlisted += 1;
    if (st === "hired") entry.hired += 1;
    countsByJob.set(app.job_id, entry);
  }

  const enrichedJobs = jobs.map((j) => ({
    ...j,
    application_count: countsByJob.get(j.id)?.total ?? 0,
    new_count: countsByJob.get(j.id)?.newCount ?? 0,
    shortlisted_count: countsByJob.get(j.id)?.shortlisted ?? 0,
    hired_count: countsByJob.get(j.id)?.hired ?? 0,
  }));

  // Map next/latest interview per application
  const interviewByApp = new Map<string, any>();
  for (const iv of allInterviews) {
    const existing = interviewByApp.get(iv.application_id);
    if (!existing || Date.parse(iv.scheduled_start) > Date.parse(existing.scheduled_start)) {
      interviewByApp.set(iv.application_id, iv);
    }
  }

  const normalizedApps = allApps.map((a) => {
    const job = a.job_id ? jobById.get(a.job_id) : null;
    const iv = interviewByApp.get(a.id) ?? null;
    const stage = normalizeStage(a.stage);
    return {
      ...a,
      stage,
      job_title: job?.title || a.job_title_snapshot || "Unlinked application",
      job_type: job?.type || null,
      job_department: job?.department || a.department_snapshot || null,
      job_status: job?.status || null,
      reviewer_name: a.reviewer_id ? (reviewerNameById.get(a.reviewer_id) ?? null) : null,
      next_interview_at: iv?.scheduled_start ?? null,
      next_interview_status: iv?.status ?? null,
      submitted_at: a.submitted_at || a.created_at,
      rating_max: a.rating_max || 5,
    };
  });

  // Server-side filtering for Applications list
  const rangeDays = filters.range === "7d" ? 7 : filters.range === "90d" ? 90 : filters.range === "all" ? null : 30;
  const cutoffMs = rangeDays ? Date.now() - rangeDays * 86400 * 1000 : null;
  const search = (filters.q || "").trim().toLowerCase();

  const filteredApps = normalizedApps.filter((a) => {
    if (filters.job && filters.job !== "all" && a.job_id !== filters.job) return false;
    if (filters.stage && filters.stage !== "all" && a.stage !== normalizeStage(filters.stage)) return false;
    if (filters.type && filters.type !== "all" && (a.job_type || "").toLowerCase() !== filters.type.toLowerCase()) return false;
    if (filters.reviewer && filters.reviewer !== "all" && a.reviewer_id !== filters.reviewer) return false;
    if (filters.rating && filters.rating !== "all") {
      const minR = Number(filters.rating);
      if (!Number.isNaN(minR) && (a.rating == null || a.rating < minR)) return false;
    }
    if (search) {
      const hay = `${a.candidate_name} ${a.candidate_email} ${a.job_title} ${a.receipt_code || ""} ${a.phone_e164 || a.phone_raw || ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const page = Math.max(1, Number(filters.page || 1));
  const pageSize = 25;
  const totalFiltered = filteredApps.length;
  const pagedApps = filteredApps.slice((page - 1) * pageSize, page * pageSize);

  // Today's interviews in org timezone (independent of submission date filter!)
  const todayIso = new Date().toLocaleDateString("en-CA", { timeZone: timezone });
  const enrichedInterviews = allInterviews.map((iv) => {
    const app = normalizedApps.find((a) => a.id === iv.application_id);
    const localDay = new Date(iv.scheduled_start).toLocaleDateString("en-CA", { timeZone: timezone });
    return {
      ...iv,
      candidate_name: app?.candidate_name || "Candidate",
      candidate_email: app?.candidate_email || "",
      job_title: app?.job_title || "Role",
      interviewer_name: iv.interviewer_id ? (reviewerNameById.get(iv.interviewer_id) ?? "Unassigned") : "Unassigned",
      is_today: localDay === todayIso,
      is_upcoming: Date.parse(iv.scheduled_start) >= Date.now() && ["scheduled", "rescheduled"].includes(iv.status),
    };
  });

  // Charts & KPIs (unique applications, not events!)
  const byOpeningMap = new Map<string, { jobId: string; title: string; status: string; count: number }>();
  for (const j of enrichedJobs) {
    byOpeningMap.set(j.id, { jobId: j.id, title: j.title, status: j.status, count: j.application_count });
  }
  const unlinkedCount = normalizedApps.filter((a) => !a.job_id).length;

  const stageCounts: Record<string, number> = {};
  for (const s of RECRUITMENT_STAGES) stageCounts[s] = 0;
  for (const a of normalizedApps) {
    stageCounts[a.stage] = (stageCounts[a.stage] || 0) + 1;
  }

  // Submissions over time (last 30d default or selected range)
  const trendMap = new Map<string, number>();
  const trendApps = cutoffMs
    ? normalizedApps.filter((a) => Date.parse(a.submitted_at) >= cutoffMs)
    : normalizedApps;
  for (const a of trendApps) {
    const day = new Date(a.submitted_at).toLocaleDateString("en-CA", { timeZone: timezone });
    trendMap.set(day, (trendMap.get(day) || 0) + 1);
  }
  const submissionsOverTime = Array.from(trendMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));

  // Needs matching (restricted to executive recovery operators)
  const needsMatching: Array<{
    kind: "unlinked_application" | "contact_only";
    applicationId: string | null;
    contactId: string | null;
    candidateName: string;
    candidateEmail: string;
    phone: string | null;
    serviceLabel: string | null;
    submittedAt: string;
    suggestedJobId: string | null;
    suggestedJobTitle: string | null;
    matchReason: string;
    ambiguous: boolean;
  }> = [];

  if (isExecutive) {
    const linkedContactIds = new Set(allApps.map((a) => a.legacy_contact_id).filter(Boolean));
    const appEmails = new Set(allApps.map((a) => (a.candidate_email || "").toLowerCase()));
    const legacyContacts = (legacyContactsRes.data ?? []).filter((c) =>
      /^Application\s*·\s*/i.test(String(c.service || ""))
    );

    const suggestJob = (titleHint: string) => {
      const clean = titleHint.replace(/^Application\s*·\s*/i, "").trim().toLowerCase();
      if (!clean) return { id: null, title: null, reason: "No job title recorded in legacy note.", ambiguous: true };
      const exact = jobs.filter((j) => (j.title || "").trim().toLowerCase() === clean);
      if (exact.length === 1) {
        return {
          id: exact[0].id as string,
          title: exact[0].title as string,
          reason: `Exact unique title match ("${exact[0].title}", ${exact[0].status})`,
          ambiguous: false,
        };
      }
      if (exact.length > 1) {
        return {
          id: null,
          title: null,
          reason: `${exact.length} vacancies share the title "${titleHint}" — human selection required.`,
          ambiguous: true,
        };
      }
      return {
        id: null,
        title: null,
        reason: `No vacancy titled "${titleHint}" found — select target vacancy manually.`,
        ambiguous: true,
      };
    };

    for (const app of allApps) {
      if (app.job_id) continue;
      const matchingContact = legacyContacts.find(
        (c) => (c.email || "").toLowerCase() === (app.candidate_email || "").toLowerCase()
      );
      const firstLine = String(app.cv_notes || "").split("\n")[0] || matchingContact?.service || "";
      const suggestion = suggestJob(firstLine);
      needsMatching.push({
        kind: "unlinked_application",
        applicationId: app.id,
        contactId: matchingContact?.id ?? null,
        candidateName: app.candidate_name,
        candidateEmail: app.candidate_email,
        phone: app.phone_raw || matchingContact?.phone || null,
        serviceLabel: matchingContact?.service || firstLine || null,
        submittedAt: app.submitted_at || app.created_at,
        suggestedJobId: suggestion.id,
        suggestedJobTitle: suggestion.title,
        matchReason: suggestion.reason,
        ambiguous: suggestion.ambiguous,
      });
    }

    for (const c of legacyContacts) {
      if (linkedContactIds.has(c.id)) continue;
      if (appEmails.has((c.email || "").toLowerCase())) continue;
      const suggestion = suggestJob(c.service || "");
      needsMatching.push({
        kind: "contact_only",
        applicationId: null,
        contactId: c.id,
        candidateName: c.name,
        candidateEmail: c.email,
        phone: c.phone || null,
        serviceLabel: c.service || null,
        submittedAt: c.created_at,
        suggestedJobId: suggestion.id,
        suggestedJobTitle: suggestion.title,
        matchReason: suggestion.reason,
        ambiguous: suggestion.ambiguous,
      });
    }
  }

  return {
    error: null,
    code: null,
    data: {
      organizationName: orgRes.data?.name || "Prolx Limited",
      timezone,
      isExecutive,
      canManage: hasOrgGrant,
      currentUserName: access.profile.full_name || access.email || "Hiring Reviewer",
      currentUserId: access.userId,
      kpis: {
        totalApplications: normalizedApps.length,
        newApplications: stageCounts.new || 0,
        activeJobs: enrichedJobs.filter((j) => j.status === "Open" && !j.archived_at).length,
        shortlisted: stageCounts.shortlisted || 0,
        todayInterviews: enrichedInterviews.filter((i) => i.is_today && i.status !== "cancelled").length,
        hired: stageCounts.hired || 0,
        needsMatchingCount: needsMatching.length,
        unlinkedCount,
      },
      jobs: enrichedJobs,
      applications: pagedApps,
      totalFiltered,
      page,
      pageSize,
      hasMore: page * pageSize < totalFiltered,
      interviews: enrichedInterviews,
      interviewers,
      charts: {
        byOpening: Array.from(byOpeningMap.values()),
        submissionsOverTime,
        stageDistribution: RECRUITMENT_STAGES.map((stage) => ({
          stage,
          count: stageCounts[stage] || 0,
        })),
        outcomes: [
          { outcome: "hired", label: "Hired", count: stageCounts.hired || 0 },
          { outcome: "offer", label: "Offer", count: stageCounts.offer || 0 },
          { outcome: "on_hold", label: "On hold", count: stageCounts.on_hold || 0 },
          { outcome: "rejected", label: "Rejected", count: stageCounts.rejected || 0 },
          { outcome: "withdrawn", label: "Withdrawn", count: stageCounts.withdrawn || 0 },
        ],
      },
      needsMatching,
    },
  };
}

export async function getCandidateProfileAction(
  orgId: string,
  workspace: Workspace,
  applicationId: string
) {
  if (!UUID_RE.test(applicationId)) {
    return { error: "Invalid application ID.", data: null };
  }
  const access = await resolveCurrentUserAccess();
  if (!access || !access.profile || access.profile.status !== "active") {
    return { error: "Session expired.", data: null };
  }
  const hasOrgGrant = access.grants.some(
    (g) => g.organization_id === orgId && (g.workspace === "executive" || g.workspace === "hr")
  );
  const admin = createServiceClient();

  if (!hasOrgGrant) {
    const { data: assigned } = await admin
      .from("recruitment_interviewers")
      .select("application_id, can_view_notes")
      .eq("organization_id", orgId)
      .eq("application_id", applicationId)
      .eq("profile_id", access.userId)
      .maybeSingle();
    if (!assigned) {
      return { error: "You are not authorized to view this candidate.", data: null };
    }
  }

  const [appRes, interviewsRes, scorecardsRes, commsRes, eventsRes] = await Promise.all([
    admin
      .from("recruitment_applications")
      .select("*")
      .eq("id", applicationId)
      .eq("organization_id", orgId)
      .maybeSingle(),
    admin
      .from("recruitment_interviews")
      .select("*")
      .eq("application_id", applicationId)
      .eq("organization_id", orgId)
      .order("scheduled_start", { ascending: false }),
    admin
      .from("recruitment_scorecards")
      .select("*")
      .eq("application_id", applicationId)
      .eq("organization_id", orgId)
      .order("round_number", { ascending: true }),
    admin
      .from("recruitment_communications")
      .select("*")
      .eq("application_id", applicationId)
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false }),
    admin
      .from("recruitment_application_events")
      .select("*")
      .eq("application_id", applicationId)
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false }),
  ]);

  if (appRes.error || !appRes.data) {
    return { error: "Candidate application not found.", data: null };
  }

  const app = appRes.data;
  const jobRes = app.job_id
    ? await admin.from("career_jobs").select("*").eq("id", app.job_id).maybeSingle()
    : { data: null };

  // Short-lived signed URL for private CV (120 seconds)
  let cvSignedUrl: string | null = null;
  if (app.cv_storage_path) {
    const signed = await admin.storage
      .from("recruitment-cvs")
      .createSignedUrl(app.cv_storage_path, 120);
    cvSignedUrl = signed.data?.signedUrl ?? null;
  }

  return {
    error: null,
    data: {
      application: {
        ...app,
        stage: normalizeStage(app.stage),
        job_title: jobRes.data?.title || app.job_title_snapshot || "Unlinked application",
        job_department: jobRes.data?.department || app.department_snapshot || null,
        rating_max: app.rating_max || jobRes.data?.rating_scale_max || 5,
      },
      job: jobRes.data ?? null,
      cvSignedUrl,
      interviews: interviewsRes.error ? [] : (interviewsRes.data ?? []),
      scorecards: scorecardsRes.error ? [] : (scorecardsRes.data ?? []),
      communications: commsRes.error ? [] : (commsRes.data ?? []),
      events: eventsRes.error ? [] : (eventsRes.data ?? []),
      emailConfigured: Boolean(process.env.RESEND_API_KEY) || process.env.PROLX_EMAIL_DRY_RUN === "1",
    },
  };
}

export async function updateApplicationStageAction(
  orgId: string,
  workspace: Workspace,
  applicationId: string,
  stage: string,
  note?: string
) {
  const perm = await verifyWorkspacePermission(orgId, ["executive", "hr"]);
  if (!perm.authorized) return { ok: false, error: perm.error || "Unauthorized" };

  const normalized = normalizeStage(stage);
  const supabase = await createClient();
  const res = await supabase.rpc("prolx_update_application_stage_v4", {
    p_org: orgId,
    p_workspace: workspace,
    p_app_id: applicationId,
    p_stage: normalized,
    p_note: note?.trim() || null,
  });

  if (res.error) {
    return { ok: false, error: res.error.message };
  }

  revalidateRecruitmentPaths();
  return { ok: true, stage: normalized };
}

export async function saveVacancyAction(
  orgId: string,
  workspace: Workspace,
  payload: {
    id?: string;
    title: string;
    type: string;
    department: string;
    location: string;
    compensation_type?: string;
    workplace_type?: string;
    description: string;
    responsibilities?: string;
    requirements: string;
    application_deadline?: string | null;
    status: "Draft" | "Open" | "Paused" | "Closed" | "Archived";
    rating_scale_max?: 5 | 6;
    application_form_config?: ApplicationFormConfig | null;
    formTouched?: boolean;
    expectedFormVersion?: number | null;
  }
) {
  const perm = await verifyWorkspacePermission(orgId, ["executive", "hr"]);
  if (!perm.authorized) return { ok: false, error: perm.error || "Unauthorized" };

  const title = payload.title.trim();
  if (title.length < 2 || title.length > 160) {
    return { ok: false, error: "Vacancy title must be 2–160 characters." };
  }

  if (payload.formTouched && payload.application_form_config) {
    const check = validateFormConfig(payload.application_form_config);
    if (!check.valid) {
      return { ok: false, error: check.errors[0] || "Invalid application form configuration." };
    }
  }

  const admin = createServiceClient();
  const row: Record<string, unknown> = {
    organization_id: orgId,
    title,
    type: payload.type.trim() || "Full-time",
    department: payload.department.trim() || "Engineering",
    location: payload.location.trim() || "Abbottabad",
    compensation_type: payload.compensation_type || "negotiable",
    workplace_type: payload.workplace_type || "on_site",
    description: payload.description.trim(),
    responsibilities: payload.responsibilities?.trim() || null,
    requirements: payload.requirements.trim(),
    application_deadline: payload.application_deadline || null,
    status: payload.status,
    hiring_owner_id: perm.access?.userId ?? null,
    rating_scale_max: payload.rating_scale_max === 6 ? 6 : 5,
    archived_at: payload.status === "Archived" ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  };

  if (payload.id) {
    const existingRes = await admin
      .from("career_jobs")
      .select("rating_scale_max, application_form_version")
      .eq("id", payload.id)
      .eq("organization_id", orgId)
      .maybeSingle();

    if (existingRes.error || !existingRes.data) {
      return { ok: false, error: "Vacancy not found in your organization." };
    }

    if (
      payload.formTouched &&
      payload.expectedFormVersion != null &&
      existingRes.data.application_form_version != null &&
      existingRes.data.application_form_version !== payload.expectedFormVersion
    ) {
      return {
        ok: false,
        stale: true,
        error: "Another editor updated this vacancy's application form. Reload before saving to avoid overwriting their changes.",
      };
    }

    const { count } = await admin
      .from("recruitment_scorecards")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId);
    if ((count ?? 0) > 0 && existingRes.data.rating_scale_max) {
      row.rating_scale_max = existingRes.data.rating_scale_max;
    }

    if (payload.formTouched && payload.application_form_config) {
      row.application_form_config = payload.application_form_config;
      row.application_form_version = Number(existingRes.data.application_form_version || 1) + 1;
      row.application_form_updated_at = new Date().toISOString();
    }

    const { data, error } = await admin
      .from("career_jobs")
      .update(row)
      .eq("id", payload.id)
      .eq("organization_id", orgId)
      .select()
      .single();
    if (error) return { ok: false, error: error.message };
    revalidateRecruitmentPaths(payload.id);
    return { ok: true, data };
  }

  if (payload.application_form_config) {
    row.application_form_config = payload.application_form_config;
    row.application_form_version = 1;
    row.application_form_updated_at = new Date().toISOString();
  }

  const { data, error } = await admin.from("career_jobs").insert(row).select().single();
  if (error) return { ok: false, error: error.message };
  revalidateRecruitmentPaths(data?.id);
  return { ok: true, data };
}

export async function saveCmsCareerJobAction(payload: Parameters<typeof saveVacancyAction>[2]) {
  const access = await resolveCurrentUserAccess();
  if (!access || !access.organizationId) {
    return { ok: false, error: "Session expired. Please sign in again." };
  }
  const ws: Workspace = access.isSuperAdmin ? "executive" : "hr";
  return saveVacancyAction(access.organizationId, ws, payload);
}

export async function scheduleInterviewAction(
  orgId: string,
  workspace: Workspace,
  payload: {
    applicationId: string;
    interviewId?: string;
    interviewerId: string;
    scheduledStartIso: string;
    durationMinutes: number;
    timezone: string;
    roundNumber: number;
    roundLabel: string;
    mode: "in_person" | "video" | "phone";
    locationOrLink?: string;
    notes?: string;
  }
) {
  const perm = await verifyWorkspacePermission(orgId, ["executive", "hr"]);
  if (!perm.authorized) return { ok: false, error: perm.error || "Unauthorized" };

  const supabase = await createClient();
  const res = await supabase.rpc("prolx_schedule_interview_v4", {
    p_org: orgId,
    p_workspace: workspace,
    p_app_id: payload.applicationId,
    p_interviewer_id: payload.interviewerId || null,
    p_start: payload.scheduledStartIso,
    p_duration_min: Math.max(10, Math.min(480, Number(payload.durationMinutes || 30))),
    p_timezone: payload.timezone || "Asia/Karachi",
    p_round_number: Math.max(1, Math.min(10, Number(payload.roundNumber || 1))),
    p_round_label: payload.roundLabel?.trim() || `Round ${payload.roundNumber || 1}`,
    p_mode: payload.mode,
    p_location_or_link: payload.locationOrLink?.trim() || null,
    p_notes: payload.notes?.trim() || null,
    p_interview_id: payload.interviewId || null,
  });

  if (res.error) {
    if (res.error.message.includes("SCHEDULE_CONFLICT") || res.error.code === "23P01") {
      return {
        ok: false,
        error: "Schedule conflict: the selected interviewer already has an overlapping interview.",
        code: "CONFLICT",
      };
    }
    return { ok: false, error: res.error.message };
  }

  revalidateRecruitmentPaths();
  return { ok: true, data: res.data };
}

export async function updateInterviewStatusAction(
  orgId: string,
  workspace: Workspace,
  interviewId: string,
  status: "scheduled" | "completed" | "rescheduled" | "cancelled" | "missed"
) {
  const perm = await verifyWorkspacePermission(orgId, ["executive", "hr"]);
  if (!perm.authorized) return { ok: false, error: perm.error || "Unauthorized" };

  const admin = createServiceClient();
  const { error } = await admin
    .from("recruitment_interviews")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", interviewId)
    .eq("organization_id", orgId);

  if (error) return { ok: false, error: error.message };
  revalidateRecruitmentPaths();
  return { ok: true };
}

export async function saveScorecardAction(
  orgId: string,
  workspace: Workspace,
  payload: {
    applicationId: string;
    interviewId?: string | null;
    roundNumber: number;
    status: "draft" | "submitted";
    scoreValue: number | null;
    scoreMax: 5 | 6;
    recommendation: "hire" | "hold" | "next_round" | "do_not_hire" | null;
    criteriaScores: Array<{ key: string; label: string; rating: number | null; note: string }>;
    responsibilitiesDiscussed: string;
    evidenceFromAnswers: string;
    strengths: string;
    skillGaps: string;
    availability: string;
    proposedDuties: string;
    followUpQuestion: string;
    nextAction: string;
    followUpDate: string | null;
    privateNotes: string;
    expectedVersion: number | null;
  }
) {
  const supabase = await createClient();
  const res = await supabase.rpc("prolx_save_scorecard_v4", {
    p_org: orgId,
    p_workspace: workspace,
    p_app_id: payload.applicationId,
    p_interview_id: payload.interviewId || null,
    p_round_number: payload.roundNumber,
    p_status: payload.status,
    p_score_value: payload.scoreValue,
    p_score_max: payload.scoreMax,
    p_recommendation: payload.recommendation,
    p_criteria_scores: payload.criteriaScores,
    p_responsibilities_discussed: payload.responsibilitiesDiscussed || null,
    p_evidence_from_answers: payload.evidenceFromAnswers || null,
    p_strengths: payload.strengths || null,
    p_skill_gaps: payload.skillGaps || null,
    p_availability: payload.availability || null,
    p_proposed_duties: payload.proposedDuties || null,
    p_follow_up_question: payload.followUpQuestion || null,
    p_next_action: payload.nextAction || null,
    p_follow_up_date: payload.followUpDate || null,
    p_private_notes: payload.privateNotes || null,
    p_expected_version: payload.expectedVersion,
  });

  if (res.error) {
    if (res.error.message.includes("STALE_VERSION") || res.error.code === "40001") {
      return {
        ok: false,
        stale: true,
        error: "Another reviewer or tab saved a newer version of this scorecard. Reload to avoid overwriting their edits.",
      };
    }
    return { ok: false, error: res.error.message };
  }

  revalidateRecruitmentPaths();
  return { ok: true, data: res.data as { id: string; version: number; score_max: number; saved_at: string } };
}

export async function sendCandidateEmailAction(
  orgId: string,
  workspace: Workspace,
  payload: {
    applicationId: string;
    interviewId?: string | null;
    templateKey: string;
    recipient: string;
    subject: string;
    body: string;
    idempotencyKey?: string;
    humanApproved?: boolean;
  }
) {
  const perm = await verifyWorkspacePermission(orgId, ["executive", "hr"]);
  if (!perm.authorized || !perm.access) return { ok: false, error: perm.error || "Unauthorized" };

  if (["offer", "rejection"].includes(payload.templateKey) && !payload.humanApproved) {
    return {
      ok: false,
      error: "Offer and rejection emails require explicit human approval before sending.",
    };
  }

  const admin = createServiceClient();
  const idem = payload.idempotencyKey || `msg:${payload.applicationId}:${payload.templateKey}:${Date.now()}`;

  // Insert queued record first
  const { data: commRow, error: insertErr } = await admin
    .from("recruitment_communications")
    .insert({
      organization_id: orgId,
      application_id: payload.applicationId,
      interview_id: payload.interviewId || null,
      channel: "email",
      template_key: payload.templateKey,
      recipient: payload.recipient.trim(),
      subject: payload.subject.trim(),
      body: payload.body.trim(),
      status: "queued",
      idempotency_key: idem,
      sent_by: perm.access.userId,
    })
    .select("id")
    .single();

  if (insertErr) {
    return { ok: false, error: insertErr.message };
  }

  const sendRes = await sendRecruitmentEmail({
    to: payload.recipient.trim(),
    subject: payload.subject.trim(),
    body: payload.body.trim(),
  });

  const finalStatus = sendRes.ok
    ? "accepted"
    : sendRes.unconfigured
      ? "fallback_mailto"
      : "failed";

  await admin
    .from("recruitment_communications")
    .update({
      status: finalStatus,
      provider_message_id: sendRes.id || null,
      error_detail: sendRes.ok ? null : (sendRes.error || "Delivery failed").slice(0, 500),
      updated_at: new Date().toISOString(),
    })
    .eq("id", commRow.id);

  await admin.from("recruitment_application_events").insert({
    organization_id: orgId,
    application_id: payload.applicationId,
    event_type: "email_attempted",
    actor_id: perm.access.userId,
    summary: `Email (${payload.templateKey}) ${finalStatus}`,
    metadata: { communication_id: commRow.id, status: finalStatus },
  });

  revalidateRecruitmentPaths();
  return {
    ok: sendRes.ok,
    status: finalStatus,
    communicationId: commRow.id,
    unconfigured: sendRes.unconfigured,
    error: sendRes.error,
    mailtoUrl: `mailto:${encodeURIComponent(payload.recipient.trim())}?subject=${encodeURIComponent(payload.subject.trim())}&body=${encodeURIComponent(payload.body.trim())}`,
  };
}

export async function logWhatsAppLinkOpenedAction(
  orgId: string,
  workspace: Workspace,
  payload: {
    applicationId: string;
    interviewId?: string | null;
    recipientPhone: string;
    message: string;
  }
) {
  const perm = await verifyWorkspacePermission(orgId, ["executive", "hr"]);
  if (!perm.authorized || !perm.access) return { ok: false, error: perm.error || "Unauthorized" };

  const admin = createServiceClient();
  await admin.from("recruitment_communications").insert({
    organization_id: orgId,
    application_id: payload.applicationId,
    interview_id: payload.interviewId || null,
    channel: "whatsapp",
    template_key: "whatsapp_outreach",
    recipient: payload.recipientPhone,
    body: payload.message.slice(0, 4000),
    status: "link_opened",
    sent_by: perm.access.userId,
  });

  await admin.from("recruitment_application_events").insert({
    organization_id: orgId,
    application_id: payload.applicationId,
    event_type: "whatsapp_link_opened",
    actor_id: perm.access.userId,
    summary: "Opened WhatsApp compose link (message sending is manual)",
    metadata: { channel: "whatsapp" },
  });

  revalidateRecruitmentPaths();
  return { ok: true };
}

export async function reconcileLegacyApplicationAction(
  orgId: string,
  workspace: Workspace,
  payload: {
    targetJobId: string;
    reason: string;
    applicationId?: string | null;
    contactId?: string | null;
  }
) {
  const perm = await verifyWorkspacePermission(orgId, ["executive"]);
  if (!perm.authorized) {
    return {
      ok: false,
      error: "Only explicitly authorized executive recovery operators may reconcile legacy records.",
    };
  }

  const supabase = await createClient();
  const res = await supabase.rpc("prolx_reconcile_legacy_application", {
    p_org: orgId,
    p_workspace: workspace,
    p_target_job_id: payload.targetJobId,
    p_reason: payload.reason.trim(),
    p_application_id: payload.applicationId || null,
    p_contact_id: payload.contactId || null,
  });

  if (res.error) {
    return { ok: false, error: res.error.message };
  }

  revalidateRecruitmentPaths(payload.targetJobId);
  return { ok: true, data: res.data };
}
