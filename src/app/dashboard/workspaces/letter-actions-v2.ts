"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "../../../../supabase/server";
import { createServiceClient } from "@/lib/prolx-os/supabase-admin";
import { verifyWorkspacePermission } from "@/lib/prolx-os/workspace-permissions";
import type { Workspace } from "@/lib/prolx-os/workspaces";

const LETTER_ALLOWED_WORKSPACES: Workspace[] = ["executive", "hr", "management", "finance"];

const DEFAULT_BRANDING = (orgId: string) => ({
  organization_id: orgId,
  registered_legal_name: "PROLX (SMC-PRIVATE) LIMITED",
  public_brand_name: "Prolx Limited",
  logo_url: "/brand/prolx.png",
  dark_logo_url: "/brand/prolx-on-dark.png",
  stamp_url: "/ProlxStampsBD.png",
  official_email: "hello@prolx.cloud",
  website: "https://prolx.cloud",
  verification_base_url: "https://prolx.cloud",
  stamp_red_url: "/ChatGPT Image Dec 3, 2026, 04_43_20 PM-3.png",
  stamp_teal_url: "/ChatGPT Image Dec 3, 2026, 04_43_19 PM-2.png",
  stamp_seal_url: "/ChatGPT Image Dec 3, 2026, 04_43_18 PM-1.png",
  stamp_mode: "auto",
  default_footer_text: "PROLX (SMC-PRIVATE) LIMITED | hello@prolx.cloud | prolx.cloud",
});

export async function getCorporateLettersData(orgId: string, _workspace: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Authentication required" };

  const perm = await verifyWorkspacePermission(orgId, LETTER_ALLOWED_WORKSPACES);
  if (!perm.authorized || !perm.access) {
    return { error: "Access denied: authorized HR, Management, Finance, or Executive workspace required." };
  }

  const isExecutive = perm.access.isSuperAdmin;
  const hasFinance = perm.access.grants.some((g) => g.workspace === "finance");
  const admin = createServiceClient();

  const [lettersRes, brandRes, sigRes, profilesRes, empsRes, logsRes] = await Promise.all([
    admin
      .from("company_letters")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("company_branding_settings")
      .select("*")
      .eq("organization_id", orgId)
      .maybeSingle(),
    admin
      .from("authorized_signatories")
      .select("*")
      .eq("organization_id", orgId)
      .eq("is_active", true)
      .order("signatory_name"),
    admin
      .from("profiles")
      .select("id, full_name, email, role, status")
      .eq("status", "active")
      .order("full_name"),
    admin
      .from("employees")
      .select("profile_id, designation")
      .eq("organization_id", orgId),
    admin
      .from("letter_delivery_logs")
      .select("*")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  // Scope visibility strictly: non-executive HR/Management cannot view restricted executive/financial letters
  const allLetters = (lettersRes.data ?? []).filter((ltr: any) => {
    if (ltr.organization_id && ltr.organization_id !== orgId) return false;
    if (isExecutive) return true;
    if (ltr.created_by === user.id || ltr.recipient_id === user.id) return true;
    if (ltr.verification_level === "restricted" || ltr.is_restricted) {
      if (ltr.category === "finance" && hasFinance) return true;
      return false;
    }
    return true;
  });

  const desigMap = new Map((empsRes.data ?? []).map((e) => [e.profile_id, e.designation]));
  const recipients = (profilesRes.data ?? []).map((p) => ({
    id: p.id,
    full_name: p.full_name,
    email: p.email,
    role: p.role,
    designation: desigMap.get(p.id) ?? null,
  }));

  return {
    letters: allLetters,
    branding: brandRes.data ?? DEFAULT_BRANDING(orgId),
    signatories: sigRes.data ?? [],
    recipients,
    deliveryLogs: logsRes.data ?? [],
    error: lettersRes.error?.message || null,
  };
}

export async function createLetterV2(input: {
  orgId: string;
  workspace: string;
  letterType: string;
  category: string;
  referencePrefix: string;
  isRestricted: boolean;
  requiresCeoApproval: boolean;
  verificationLevel: "public" | "restricted";
  recipientId?: string | null;
  recipientType: string;
  recipientName: string;
  recipientEmail?: string | null;
  subject: string;
  content: Record<string, string>;
  notes?: string;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const perm = await verifyWorkspacePermission(input.orgId, LETTER_ALLOWED_WORKSPACES);
  if (!perm.authorized || !perm.access) {
    return { ok: false, error: "You do not have permission to create corporate letters." };
  }

  // HR cannot create restricted executive/financial contracts without Executive/Finance permission
  if (input.isRestricted && !perm.access.isSuperAdmin && input.category === "executive") {
    return { ok: false, error: "Only Executive / Super Admin can create restricted executive documents." };
  }

  if (!input.recipientName.trim()) return { ok: false, error: "Recipient name is required." };
  if (!input.subject.trim()) return { ok: false, error: "Subject is required." };

  // Prefer RPC first
  const { data, error } = await supabase.rpc("prolx_create_letter_v2", {
    p_org: input.orgId,
    p_workspace: input.workspace,
    p_payload: {
      letter_type: input.letterType,
      category: input.category,
      reference_prefix: input.referencePrefix,
      is_restricted: input.isRestricted,
      requires_ceo_approval: input.requiresCeoApproval,
      verification_level: input.verificationLevel,
      recipient_id: input.recipientId || null,
      recipient_type: input.recipientType,
      recipient_name: input.recipientName.trim(),
      recipient_email: input.recipientEmail?.trim() || null,
      subject: input.subject.trim(),
      content: input.content,
      notes: input.notes || null,
    },
  });

  if (!error && data) {
    revalidatePath("/dashboard/workspaces");
    return { ok: true, letter: data };
  }

  // Authorized server-side fallback when RPC rejects legacy base role checks while user holds valid HR/Management grant
  const admin = createServiceClient();
  const year = new Date().getFullYear();
  const prefix = (input.referencePrefix || "PLX-LTR").replace(/[^A-Za-z0-9-]/g, "").slice(0, 16) || "PLX-LTR";
  const seqSuffix = String(Date.now()).slice(-4);
  const letterId = `${prefix}-${year}-${seqSuffix}`;

  const { data: inserted, error: insErr } = await admin
    .from("company_letters")
    .insert({
      id: letterId,
      organization_id: input.orgId,
      letter_type: input.letterType,
      category: input.category,
      requires_ceo_approval: input.requiresCeoApproval,
      verification_level: input.isRestricted ? "restricted" : input.verificationLevel,
      recipient_id: input.recipientId || null,
      recipient_type: input.recipientType,
      recipient_name: input.recipientName.trim(),
      recipient_email: input.recipientEmail?.trim() || null,
      subject: input.subject.trim(),
      content: input.content,
      status: "draft",
      approval_status: "draft",
      created_by: user.id,
    })
    .select("*")
    .single();

  if (insErr) {
    return { ok: false, error: insErr.message || error?.message || "Failed to create letter." };
  }

  await admin.from("prolx_audit_logs").insert({
    organization_id: input.orgId,
    actor_id: user.id,
    workspace: input.workspace,
    action: "letter_created",
    resource: "company_letters",
    resource_id: inserted.id,
    changes: { letter_type: input.letterType, recipient_name: input.recipientName.trim() },
  });

  revalidatePath("/dashboard/workspaces");
  return { ok: true, letter: inserted };
}

export async function updateLetterDraftV2(input: {
  letterId: string;
  subject: string;
  recipientName: string;
  recipientEmail?: string | null;
  content: Record<string, string>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const admin = createServiceClient();
  const { data: existing } = await admin
    .from("company_letters")
    .select("id, organization_id, approval_status, verification_level, category, created_by")
    .eq("id", input.letterId)
    .maybeSingle();

  if (!existing) return { ok: false, error: "Letter not found." };

  const orgId = existing.organization_id;
  if (orgId) {
    const perm = await verifyWorkspacePermission(orgId, LETTER_ALLOWED_WORKSPACES);
    if (!perm.authorized || !perm.access) {
      return { ok: false, error: "Permission denied to edit this letter." };
    }
    if (existing.verification_level === "restricted" && !perm.access.isSuperAdmin && existing.created_by !== user.id) {
      return { ok: false, error: "Restricted document cannot be modified without Executive authorization." };
    }
  }

  if (!["draft", "changes_requested"].includes(existing.approval_status || "draft")) {
    return { ok: false, error: "Issued or approved letters are immutable. Duplicate as a new draft instead." };
  }

  const { data, error } = await admin
    .from("company_letters")
    .update({
      subject: input.subject.trim(),
      recipient_name: input.recipientName.trim(),
      recipient_email: input.recipientEmail?.trim() || null,
      content: input.content,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.letterId)
    .select("*")
    .single();

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true, letter: data };
}

export async function transitionLetterV2(input: {
  orgId: string;
  workspace: string;
  letterId: string;
  action: "submit_for_approval" | "request_changes" | "approve" | "issue" | "revoke";
  note?: string;
  signatoryId?: string | null;
  artifactHash?: string | null;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const perm = await verifyWorkspacePermission(input.orgId, LETTER_ALLOWED_WORKSPACES);
  if (!perm.authorized || !perm.access) {
    return { ok: false, error: "You do not have permission to transition corporate letters." };
  }

  const admin = createServiceClient();
  const { data: ltr } = await admin
    .from("company_letters")
    .select("*")
    .eq("id", input.letterId)
    .maybeSingle();

  if (!ltr) return { ok: false, error: "Letter not found." };

  // Strictly enforce CEO/Super Admin approval requirement
  if (
    (input.action === "approve" || input.action === "issue" || input.action === "revoke") &&
    ltr.requires_ceo_approval &&
    !perm.access.isSuperAdmin
  ) {
    return {
      ok: false,
      error: "This document requires CEO / Super Admin approval before it can be approved, issued, or revoked.",
    };
  }

  // Try RPC first
  const { data, error } = await supabase.rpc("prolx_transition_letter_v2", {
    p_org: input.orgId,
    p_workspace: input.workspace,
    p_letter_id: input.letterId,
    p_action: input.action,
    p_note: input.note?.trim() || null,
    p_signatory_id: input.signatoryId || null,
    p_artifact_hash: input.artifactHash || null,
  });

  if (!error && data) {
    revalidatePath("/dashboard/workspaces");
    return { ok: true, letter: data };
  }

  // Authorized server-side transition fallback
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: nowIso };
  if (input.action === "submit_for_approval") {
    patch.approval_status = "pending_approval";
  } else if (input.action === "request_changes") {
    patch.approval_status = "changes_requested";
  } else if (input.action === "approve") {
    patch.approval_status = "approved";
    patch.approved_by = user.id;
    patch.approved_at = nowIso;
  } else if (input.action === "issue") {
    patch.approval_status = "issued";
    patch.status = "sent";
    patch.issued_at = nowIso;
    patch.issued_by = user.id;
    patch.verification_token = ltr.verification_token || crypto.randomBytes(16).toString("hex");
  } else if (input.action === "revoke") {
    patch.approval_status = "revoked";
  }

  const { data: updated, error: updErr } = await admin
    .from("company_letters")
    .update(patch)
    .eq("id", input.letterId)
    .select("*")
    .single();

  if (updErr) return { ok: false, error: updErr.message };

  if (input.action === "issue" && updated.recipient_id) {
    await admin.from("prolx_in_app_notifications").insert({
      organization_id: input.orgId,
      profile_id: updated.recipient_id,
      title: `Official Letter Issued: ${updated.subject}`,
      body: `An official document (${updated.id}) has been issued to your Profile & Documents section.`,
      category: "documents",
      is_read: false,
    });
  }

  revalidatePath("/dashboard/workspaces");
  return { ok: true, letter: updated };
}

export async function sendLetterEmailV2(input: {
  orgId: string;
  letterId: string;
  recipientEmail: string;
  subject: string;
}) {
  const emailSchema = z.string().email();
  if (!emailSchema.safeParse(input.recipientEmail.trim()).success) {
    return { ok: false, error: "Enter a valid recipient email address." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const perm = await verifyWorkspacePermission(input.orgId, LETTER_ALLOWED_WORKSPACES);
  if (!perm.authorized) {
    return { ok: false, error: "Permission denied to email corporate letters." };
  }

  const admin = createServiceClient();
  const { data: ltr } = await admin
    .from("company_letters")
    .select("id, approval_status, verification_token, recipient_name, subject")
    .eq("id", input.letterId)
    .maybeSingle();

  if (!ltr || ltr.approval_status !== "issued") {
    return { ok: false, error: "Only officially issued letters may be emailed to recipients." };
  }

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://prolx.cloud").replace(/\/$/, "");
  const verifyUrl = ltr.verification_token ? `${siteUrl}/verify/letter/${ltr.verification_token}` : siteUrl;
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const from = process.env.EMAIL_FROM || `Prolx Limited <${process.env.PUBLIC_CONTACT_EMAIL || "hello@prolx.cloud"}>`;

  let status: "sent" | "failed" = "failed";
  let providerId: string | null = null;
  let errorMsg: string | null = null;

  if (!apiKey) {
    errorMsg = "RESEND_API_KEY is not configured; delivery logged without external send.";
  } else {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [input.recipientEmail.trim()],
          subject: input.subject.trim() || `${ltr.subject} (${ltr.id})`,
          html: `<p>Dear ${ltr.recipient_name},</p><p>Please find your official Prolx Limited document (Ref: <strong>${ltr.id}</strong>).</p><p><a href="${verifyUrl}">Verify Document Authenticity</a></p><p>Regards,<br/>Prolx Limited</p>`,
        }),
      });
      const json = await res.json();
      if (res.ok) {
        status = "sent";
        providerId = json.id || null;
      } else {
        errorMsg = json.message || `HTTP ${res.status}`;
      }
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : "Email send failed";
    }
  }

  await admin.from("letter_delivery_logs").insert({
    letter_id: ltr.id,
    organization_id: input.orgId,
    recipient_email: input.recipientEmail.trim(),
    subject: input.subject.trim() || ltr.subject,
    status,
    provider_message_id: providerId,
    error_message: errorMsg,
    sent_by: user.id,
    sent_at: status === "sent" ? new Date().toISOString() : null,
  });

  revalidatePath("/dashboard/workspaces");
  if (status === "failed") return { ok: false, error: errorMsg || "Email delivery failed." };
  return { ok: true, providerId };
}

export async function saveBrandingSettingsV2(input: {
  orgId: string;
  registered_legal_name: string;
  public_brand_name: string;
  logo_url: string;
  registered_address?: string | null;
  official_email?: string | null;
  official_phone?: string | null;
  website?: string | null;
  verification_base_url?: string | null;
  stamp_mode?: "auto" | "red" | "teal" | "seal" | "none" | null;
  default_footer_text?: string | null;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const perm = await verifyWorkspacePermission(input.orgId, ["executive"]);
  if (!perm.authorized) {
    return { ok: false, error: "Only Executive / Super Admin can update company branding settings." };
  }

  const admin = createServiceClient();
  const { error } = await admin.from("company_branding_settings").upsert({
    organization_id: input.orgId,
    registered_legal_name: input.registered_legal_name.trim(),
    public_brand_name: input.public_brand_name.trim(),
    logo_url: input.logo_url.trim() || "/brand/prolx.png",
    registered_address: input.registered_address?.trim() || null,
    official_email: input.official_email?.trim() || null,
    official_phone: input.official_phone?.trim() || null,
    website: input.website?.trim() || null,
    verification_base_url: input.verification_base_url?.trim() || null,
    stamp_mode: input.stamp_mode || "auto",
    default_footer_text: input.default_footer_text?.trim() || null,
    updated_at: new Date().toISOString(),
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true };
}
