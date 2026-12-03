"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "../../../../supabase/server";

export async function getCorporateLettersData(orgId: string, workspace: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Authentication required" };

  if (!["hr", "executive", "management", "finance"].includes(workspace)) {
    return { error: "Access denied" };
  }

  const [lettersRes, brandRes, sigRes, accountsRes, logsRes] = await Promise.all([
    supabase
      .from("company_letters")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("company_branding_settings")
      .select("*")
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase
      .from("authorized_signatories")
      .select("*")
      .eq("organization_id", orgId)
      .eq("is_active", true)
      .order("signatory_name"),
    supabase.rpc("prolx_accounts", { p_org: orgId, p_workspace: workspace === "executive" ? "executive" : "hr", p_search: "", p_offset: 0 }),
    supabase
      .from("letter_delivery_logs")
      .select("*")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  return {
    letters: lettersRes.data ?? [],
    branding: brandRes.data ?? {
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
    },
    signatories: sigRes.data ?? [],
    recipients: (accountsRes.data ?? []) as { id: string; full_name: string | null; email: string | null; role: string; designation: string | null }[],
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
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  if (!input.recipientName.trim()) return { ok: false, error: "Recipient name is required." };
  if (!input.subject.trim()) return { ok: false, error: "Subject is required." };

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

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true, letter: data };
}

export async function updateLetterDraftV2(input: {
  letterId: string;
  subject: string;
  recipientName: string;
  recipientEmail?: string | null;
  content: Record<string, string>;
}) {
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("company_letters")
    .select("approval_status")
    .eq("id", input.letterId)
    .maybeSingle();

  if (!existing) return { ok: false, error: "Letter not found." };
  if (!["draft", "changes_requested"].includes(existing.approval_status || "draft")) {
    return { ok: false, error: "Issued or approved letters are immutable. Duplicate as a new draft instead." };
  }

  const { data, error } = await supabase
    .from("company_letters")
    .update({
      subject: input.subject.trim(),
      recipient_name: input.recipientName.trim(),
      recipient_email: input.recipientEmail?.trim() || null,
      content: input.content,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.letterId)
    .select()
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
  const { data, error } = await supabase.rpc("prolx_transition_letter_v2", {
    p_org: input.orgId,
    p_workspace: input.workspace,
    p_letter_id: input.letterId,
    p_action: input.action,
    p_note: input.note?.trim() || null,
    p_signatory_id: input.signatoryId || null,
    p_artifact_hash: input.artifactHash || null,
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true, letter: data };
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
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { data: ltr } = await supabase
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

  await supabase.from("letter_delivery_logs").insert({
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
  registration_number?: string | null;
  official_email: string;
  official_phone?: string | null;
  website: string;
  verification_base_url?: string | null;
  stamp_red_url?: string | null;
  stamp_teal_url?: string | null;
  stamp_seal_url?: string | null;
  stamp_mode?: "auto" | "red" | "teal" | "seal" | "none" | null;
  default_footer_text: string;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Authentication required." };

  const { error } = await supabase
    .from("company_branding_settings")
    .upsert({
      organization_id: input.orgId,
      registered_legal_name: input.registered_legal_name.trim(),
      public_brand_name: input.public_brand_name.trim(),
      logo_url: input.logo_url.trim() || "/brand/prolx.png",
      registered_address: input.registered_address?.trim() || null,
      registration_number: input.registration_number?.trim() || null,
      official_email: input.official_email.trim(),
      official_phone: input.official_phone?.trim() || null,
      website: input.website.trim(),
      verification_base_url: input.verification_base_url?.trim() || input.website.trim(),
      stamp_red_url: input.stamp_red_url?.trim() || "/ChatGPT Image Dec 3, 2026, 04_43_20 PM-3.png",
      stamp_teal_url: input.stamp_teal_url?.trim() || "/ChatGPT Image Dec 3, 2026, 04_43_19 PM-2.png",
      stamp_seal_url: input.stamp_seal_url?.trim() || "/ChatGPT Image Dec 3, 2026, 04_43_18 PM-1.png",
      stamp_mode: input.stamp_mode || "auto",
      default_footer_text: input.default_footer_text.trim(),
      updated_by: user.id,
      updated_at: new Date().toISOString(),
    });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/dashboard/workspaces");
  return { ok: true };
}

