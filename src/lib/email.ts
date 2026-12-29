import "server-only";

export interface EmailField {
  label: string;
  value?: string | null;
}

export interface EmailDispatchResult {
  ok: boolean;
  id?: string;
  error?: string;
  skipped?: boolean;
}

function getEmailConfig() {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://prolx.cloud").replace(/\/$/, "");
  const publicEmail = (process.env.PUBLIC_CONTACT_EMAIL || "hello@prolx.cloud").trim();
  const adminEmail = (process.env.ADMIN_NOTIFICATION_EMAIL || "prolxcontact@gmail.com").trim();
  const from = (
    process.env.EMAIL_FROM ||
    (process.env.RESEND_FROM_EMAIL
      ? `PROLX LTD <${process.env.RESEND_FROM_EMAIL.trim()}>`
      : `PROLX LTD <${publicEmail}>`)
  ).trim();
  const apiKey = (process.env.RESEND_API_KEY || "").trim();

  return { siteUrl, publicEmail, adminEmail, from, apiKey };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatSubmissionTimestamp(date = new Date()): string {
  const pkt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
  return `${pkt} PKT (${date.toISOString()})`;
}

function renderBrandedEmail(opts: {
  badge: string;
  title: string;
  intro: string;
  fields: EmailField[];
  messageLabel?: string;
  messageBody?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote: string;
  siteUrl: string;
  publicEmail: string;
}) {
  const cleanFields = opts.fields.filter((f) => Boolean(f.value && String(f.value).trim()));
  const rowsHtml = cleanFields
    .map(
      (f) => `
      <tr>
        <td style="padding:10px 14px;border-bottom:1px solid #DFE8E7;font-size:12px;font-weight:600;color:#52696B;width:36%;vertical-align:top;">
          ${escapeHtml(f.label)}
        </td>
        <td style="padding:10px 14px;border-bottom:1px solid #DFE8E7;font-size:13px;font-weight:500;color:#101B1D;vertical-align:top;word-break:break-word;">
          ${escapeHtml(String(f.value).trim())}
        </td>
      </tr>`
    )
    .join("");

  const messageHtml = opts.messageBody?.trim()
    ? `
      <div style="margin-top:20px;border:1px solid #DFE8E7;border-radius:10px;background:#F5F8F8;padding:16px;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#007068;margin-bottom:8px;">
          ${escapeHtml(opts.messageLabel || "Submitted Details")}
        </div>
        <div style="font-size:13px;line-height:1.65;color:#101B1D;white-space:pre-line;">
          ${escapeHtml(opts.messageBody.trim())}
        </div>
      </div>`
    : "";

  const ctaHtml =
    opts.ctaLabel && opts.ctaUrl
      ? `
      <div style="margin-top:24px;">
        <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;background:#007068;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:600;padding:12px 22px;border-radius:8px;">
          ${escapeHtml(opts.ctaLabel)}
        </a>
      </div>`
      : "";

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;padding:0;background:#F5F8F8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#101B1D;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F5F8F8;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#FFFFFF;border:1px solid #DFE8E7;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="height:4px;background:#007068;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:22px 26px;border-bottom:1px solid #DFE8E7;background:#FFFFFF;">
              <img src="${escapeHtml(opts.siteUrl)}/brand/prolx.png" alt="PROLX LTD" width="124" style="display:block;height:auto;border:0;" />
            </td>
          </tr>
          <tr>
            <td style="padding:26px;">
              <span style="display:inline-block;background:#EAF5F3;color:#007068;border:1px solid #bfe0da;border-radius:999px;padding:4px 12px;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">
                ${escapeHtml(opts.badge)}
              </span>
              <h1 style="margin:14px 0 8px;font-size:22px;line-height:1.25;font-weight:700;color:#101B1D;">
                ${escapeHtml(opts.title)}
              </h1>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#52696B;">
                ${escapeHtml(opts.intro)}
              </p>

              ${
                rowsHtml
                  ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #DFE8E7;border-radius:10px;border-collapse:separate;overflow:hidden;">${rowsHtml}</table>`
                  : ""
              }

              ${messageHtml}
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 26px;background:#F5F8F8;border-top:1px solid #DFE8E7;font-size:11px;line-height:1.6;color:#52696B;">
              <div style="font-weight:600;color:#101B1D;">PROLX (SMC-PRIVATE) LIMITED · TECHNOLOGY | PRODUCTS | SOLUTIONS</div>
              <div>${escapeHtml(opts.footerNote)}</div>
              <div>Official Website: <a href="${escapeHtml(opts.siteUrl)}" style="color:#007068;text-decoration:none;">${escapeHtml(opts.siteUrl)}</a> · Email: <a href="mailto:${escapeHtml(opts.publicEmail)}" style="color:#007068;text-decoration:none;">${escapeHtml(opts.publicEmail)}</a></div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `[${opts.badge}] ${opts.title}`,
    "",
    opts.intro,
    "",
    ...cleanFields.map((f) => `${f.label}: ${f.value}`),
    opts.messageBody?.trim() ? `\n${opts.messageLabel || "Details"}:\n${opts.messageBody.trim()}` : "",
    opts.ctaUrl ? `\n${opts.ctaLabel || "Open"}: ${opts.ctaUrl}` : "",
    "",
    `PROLX (SMC-PRIVATE) LIMITED | ${opts.publicEmail} | ${opts.siteUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  return { html, text };
}

async function sendViaResend(payload: {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}): Promise<EmailDispatchResult> {
  const { apiKey, from } = getEmailConfig();
  if (!apiKey) {
    console.warn("[PROLX Email] RESEND_API_KEY is missing; skipping email send:", payload.subject);
    return { ok: false, skipped: true, error: "RESEND_API_KEY not configured" };
  }

  const body = JSON.stringify({
    from,
    to: [payload.to],
    subject: payload.subject,
    html: payload.html,
    text: payload.text,
    ...(payload.replyTo ? { reply_to: payload.replyTo } : {}),
  });

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body,
      });

      const resText = await response.text();
      if (response.ok) {
        let id: string | undefined;
        try {
          id = JSON.parse(resText)?.id;
        } catch {}
        return { ok: true, id };
      }

      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt === 1) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }

      console.error("[PROLX Email] Resend API rejected email:", {
        status: response.status,
        subject: payload.subject,
        to: payload.to,
        body: resText,
      });
      return { ok: false, error: `Resend HTTP ${response.status}: ${resText}` };
    } catch (err: any) {
      if (attempt === 1) {
        await new Promise((r) => setTimeout(r, 400));
        continue;
      }
      console.error("[PROLX Email] Network error sending email:", err?.message || err);
      return { ok: false, error: err?.message || "Network error" };
    }
  }

  return { ok: false, error: "Unknown email dispatch error" };
}

export async function notifyAdminAndCustomer(params: {
  eventTitle: string;
  categoryBadge: string;
  customerName: string;
  customerEmail: string;
  referenceId?: string;
  fields: EmailField[];
  messageLabel?: string;
  messageBody?: string;
  adminDashboardPath?: string;
  customerAckSubject: string;
  customerAckIntro: string;
  customerAckNextSteps: string;
}) {
  const { siteUrl, publicEmail, adminEmail } = getEmailConfig();
  const submittedAt = formatSubmissionTimestamp();
  const refId = params.referenceId || "Recorded in CMS";
  const dashboardUrl = `${siteUrl}${params.adminDashboardPath || "/dashboard"}`;

  // 1. Administrative Notification -> ADMIN_NOTIFICATION_EMAIL (prolxcontact@gmail.com)
  const adminRendered = renderBrandedEmail({
    badge: `Admin Alert · ${params.categoryBadge}`,
    title: params.eventTitle,
    intro: `A new ${params.categoryBadge.toLowerCase()} submission requires review in the PROLX Admin Dashboard.`,
    fields: [
      { label: "Customer / Sender", value: params.customerName },
      { label: "Email (Reply-To)", value: params.customerEmail },
      { label: "Reference ID", value: refId },
      { label: "Submitted At", value: submittedAt },
      ...params.fields,
    ],
    messageLabel: params.messageLabel,
    messageBody: params.messageBody,
    ctaLabel: "Review in Admin Dashboard",
    ctaUrl: dashboardUrl,
    footerNote: "Internal administrative notification. Reply directly to respond to the sender.",
    siteUrl,
    publicEmail,
  });

  const adminPromise = sendViaResend({
    to: adminEmail,
    subject: `[PROLX] ${params.eventTitle} — ${params.customerName}`,
    html: adminRendered.html,
    text: adminRendered.text,
    replyTo: params.customerEmail,
  });

  // 2. Customer Acknowledgment -> Customer's Email
  const customerRendered = renderBrandedEmail({
    badge: "Confirmation Received",
    title: params.customerAckSubject,
    intro: params.customerAckIntro,
    fields: [
      { label: "Reference ID", value: refId },
      { label: "Submitted At", value: submittedAt },
      ...params.fields,
    ],
    messageLabel: "What Happens Next",
    messageBody: params.customerAckNextSteps,
    ctaLabel: "Visit PROLX Website",
    ctaUrl: siteUrl,
    footerNote: `Need to add more context? Simply reply to this email or write to ${publicEmail}.`,
    siteUrl,
    publicEmail,
  });

  const customerPromise = sendViaResend({
    to: params.customerEmail,
    subject: `${params.customerAckSubject} | PROLX LTD`,
    html: customerRendered.html,
    text: customerRendered.text,
    replyTo: publicEmail,
  });

  const [adminResult, customerResult] = await Promise.allSettled([adminPromise, customerPromise]);
  return {
    adminResult:
      adminResult.status === "fulfilled"
        ? adminResult.value
        : { ok: false, error: "Admin email promise rejected" },
    customerResult:
      customerResult.status === "fulfilled"
        ? customerResult.value
        : { ok: false, error: "Customer email promise rejected" },
  };
}

export async function sendRecruitmentEmail(params: {
  to: string;
  subject: string;
  body: string;
  badge?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  replyTo?: string;
}): Promise<EmailDispatchResult & { unconfigured?: boolean; dryRun?: boolean }> {
  const { siteUrl, publicEmail, apiKey } = getEmailConfig();
  if (process.env.PROLX_EMAIL_DRY_RUN === "1") {
    return {
      ok: true,
      id: `dryrun-${Date.now()}`,
      dryRun: true,
    };
  }
  if (!apiKey) {
    return {
      ok: false,
      skipped: true,
      unconfigured: true,
      error: "RESEND_API_KEY is not configured in the environment.",
    };
  }
  const rendered = renderBrandedEmail({
    badge: params.badge || "PROLX Recruitment",
    title: params.subject,
    intro: "Message from the PROLX Hiring Team.",
    fields: [],
    messageLabel: "Message",
    messageBody: params.body,
    ctaLabel: params.ctaLabel,
    ctaUrl: params.ctaUrl,
    footerNote: `Reply directly to this email or contact ${publicEmail}.`,
    siteUrl,
    publicEmail,
  });
  return sendViaResend({
    to: params.to,
    subject: params.subject,
    html: rendered.html,
    text: rendered.text,
    replyTo: params.replyTo || publicEmail,
  });
}

export async function notifyAdminEvent(params: {
  eventTitle: string;
  categoryBadge: string;
  intro: string;
  fields: EmailField[];
  replyTo?: string;
  adminDashboardPath?: string;
}) {
  const { siteUrl, publicEmail, adminEmail } = getEmailConfig();
  const dashboardUrl = `${siteUrl}${params.adminDashboardPath || "/dashboard"}`;
  const rendered = renderBrandedEmail({
    badge: `Admin Alert · ${params.categoryBadge}`,
    title: params.eventTitle,
    intro: params.intro,
    fields: [{ label: "Event Time", value: formatSubmissionTimestamp() }, ...params.fields],
    ctaLabel: "Open Admin Dashboard",
    ctaUrl: dashboardUrl,
    footerNote: "Internal administrative notification from PROLX platform.",
    siteUrl,
    publicEmail,
  });

  return sendViaResend({
    to: adminEmail,
    subject: `[PROLX] ${params.eventTitle}`,
    html: rendered.html,
    text: rendered.text,
    replyTo: params.replyTo,
  });
}

