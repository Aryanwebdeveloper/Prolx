import { workspacePath, type WorkspaceGrant } from "./workspaces";

export const RECRUITMENT_STAGES = [
  "new",
  "reviewing",
  "shortlisted",
  "interview_scheduled",
  "interviewed",
  "offer",
  "hired",
  "on_hold",
  "rejected",
  "withdrawn",
] as const;

export type RecruitmentStage = (typeof RECRUITMENT_STAGES)[number];

export const ACTIVE_PIPELINE_STAGES: readonly RecruitmentStage[] = [
  "new",
  "reviewing",
  "shortlisted",
  "interview_scheduled",
  "interviewed",
  "offer",
  "hired",
];

export const STAGE_LABELS: Record<string, string> = {
  new: "New",
  applied: "New",
  reviewing: "Reviewing",
  screening: "Reviewing",
  shortlisted: "Shortlisted",
  interview_scheduled: "Interview scheduled",
  interview: "Interviewed",
  interviewed: "Interviewed",
  evaluation: "Interviewed",
  offer: "Offer",
  hired: "Hired",
  on_hold: "On hold",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

export function normalizeStage(stage: string | null | undefined): RecruitmentStage {
  const key = (stage || "new").trim().toLowerCase();
  if (key === "applied") return "new";
  if (key === "screening") return "reviewing";
  if (key === "interview" || key === "evaluation") return "interviewed";
  if ((RECRUITMENT_STAGES as readonly string[]).includes(key)) {
    return key as RecruitmentStage;
  }
  return "new";
}

export function stageLabel(stage: string | null | undefined): string {
  return STAGE_LABELS[normalizeStage(stage)] ?? "New";
}

export function nextContextualStage(stage: string | null | undefined): {
  stage: RecruitmentStage;
  label: string;
} | null {
  switch (normalizeStage(stage)) {
    case "new":
      return { stage: "reviewing", label: "Mark Reviewing" };
    case "reviewing":
      return { stage: "shortlisted", label: "Shortlist" };
    case "shortlisted":
      return { stage: "interview_scheduled", label: "Mark Interview Scheduled" };
    case "interview_scheduled":
      return { stage: "interviewed", label: "Mark Interviewed" };
    case "interviewed":
      return { stage: "offer", label: "Move to Offer" };
    case "offer":
      return { stage: "hired", label: "Record Hired" };
    default:
      return null;
  }
}

export const RECRUITMENT_TABS = [
  "overview",
  "jobs",
  "applications",
  "interviews",
  "needs_matching",
] as const;

export type RecruitmentTab = (typeof RECRUITMENT_TABS)[number];

export const COUNTRY_DIAL_CODES = [
  { code: "+92", label: "Pakistan (+92)", iso: "PK" },
  { code: "+44", label: "United Kingdom (+44)", iso: "GB" },
  { code: "+1", label: "United States / Canada (+1)", iso: "US" },
  { code: "+971", label: "UAE (+971)", iso: "AE" },
  { code: "+966", label: "Saudi Arabia (+966)", iso: "SA" },
  { code: "+33", label: "France (+33)", iso: "FR" },
  { code: "+49", label: "Germany (+49)", iso: "DE" },
  { code: "+61", label: "Australia (+61)", iso: "AU" },
] as const;

/**
 * Normalizes a phone/WhatsApp number to E.164 format.
 * Specifically normalizes Pakistani mobile numbers entered as 03XXXXXXXXX to +923XXXXXXXXX,
 * and supports international country code selection for other countries.
 */
export function normalizeWhatsAppPhone(
  raw: string | null | undefined,
  countryCode = "+92"
): { e164: string | null; digits: string | null; valid: boolean } {
  const input = (raw || "").trim();
  if (!input) return { e164: null, digits: null, valid: true };

  // Strip spaces, dashes, dots, parentheses
  let cleaned = input.replace(/[\s\-().]/g, "");
  if (cleaned.startsWith("00")) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  // Pakistani local mobile: 03XXXXXXXXX (11 digits) -> +923XXXXXXXXX
  if (/^03\d{9}$/.test(cleaned)) {
    const e164 = `+92${cleaned.slice(1)}`;
    return { e164, digits: e164.slice(1), valid: true };
  }

  // Pakistani mobile without leading 0: 3XXXXXXXXX (10 digits) when countryCode is +92
  if (countryCode === "+92" && /^3\d{9}$/.test(cleaned)) {
    const e164 = `+92${cleaned}`;
    return { e164, digits: e164.slice(1), valid: true };
  }

  // Already E.164
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return { e164: cleaned, digits: cleaned.slice(1), valid: true };
  }

  // Leading 0 with other selected country code
  if (/^0\d{7,13}$/.test(cleaned) && /^\+[1-9]\d{0,3}$/.test(countryCode)) {
    const e164 = `${countryCode}${cleaned.slice(1)}`;
    if (/^\+[1-9]\d{7,14}$/.test(e164)) {
      return { e164, digits: e164.slice(1), valid: true };
    }
  }

  // Bare local digits with selected country code
  if (/^\d{7,14}$/.test(cleaned) && /^\+[1-9]\d{0,3}$/.test(countryCode)) {
    const ccDigits = countryCode.slice(1);
    const e164 = cleaned.startsWith(ccDigits) ? `+${cleaned}` : `${countryCode}${cleaned}`;
    if (/^\+[1-9]\d{7,14}$/.test(e164)) {
      return { e164, digits: e164.slice(1), valid: true };
    }
  }

  return { e164: null, digits: null, valid: false };
}

export function buildWhatsAppUrl(
  phoneE164OrRaw: string | null | undefined,
  message: string,
  countryCode = "+92"
): string | null {
  const normalized = normalizeWhatsAppPhone(phoneE164OrRaw, countryCode);
  if (!normalized.valid || !normalized.digits) return null;
  const trimmed = message.trim();
  return `https://wa.me/${normalized.digits}?text=${encodeURIComponent(trimmed)}`;
}

export function defaultWhatsAppMessage(opts: {
  candidateName: string;
  roleTitle: string;
  senderName: string;
  interviewDetails?: string | null;
}): string {
  const firstName = (opts.candidateName || "there").trim().split(/\s+/)[0] || "there";
  const sender = (opts.senderName || "the PROLX hiring team").trim().split(/\s+/)[0] || "PROLX";
  if (opts.interviewDetails) {
    return `Hi ${firstName}, this is ${sender} from Prolx about your ${opts.roleTitle} application. Your interview is scheduled for ${opts.interviewDetails}. Please confirm if this time works for you.`;
  }
  return `Hi ${firstName}, this is ${sender} from Prolx about your ${opts.roleTitle} application. Are you available for a short interview?`;
}

export function validateSafeHttpUrl(raw: string | null | undefined): {
  url: string | null;
  valid: boolean;
} {
  const value = (raw || "").trim();
  if (!value) return { url: null, valid: true };
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return { url: null, valid: false };
    }
    return { url: parsed.href, valid: true };
  } catch {
    return { url: null, valid: false };
  }
}

export function isPdfMagicBytes(buffer: Uint8Array): boolean {
  if (buffer.byteLength < 5) return false;
  return (
    buffer[0] === 0x25 && // %
    buffer[1] === 0x50 && // P
    buffer[2] === 0x44 && // D
    buffer[3] === 0x46 && // F
    buffer[4] === 0x2d // -
  );
}

export type ScorecardCriterionDef = {
  key: string;
  label: string;
  description: string;
};

export const SALES_MARKETING_CRITERIA: ScorecardCriterionDef[] = [
  { key: "communication", label: "Communication", description: "Clarity, structure, and confidence in explaining value." },
  { key: "lead_research", label: "Lead research", description: "Ability to identify prospects, niches, and decision-makers." },
  { key: "outreach_approach", label: "Outreach approach", description: "Relevant, non-spammy messaging tailored to business problems." },
  { key: "listening", label: "Listening", description: "Asks discovery questions before pitching a solution." },
  { key: "follow_up", label: "Follow-up", description: "Consistency, CRM hygiene, and respectful follow-up cadence." },
];

export const DEFAULT_ENGINEERING_CRITERIA: ScorecardCriterionDef[] = [
  { key: "problem_solving", label: "Problem solving", description: "Breaks down ambiguous requirements cleanly." },
  { key: "technical_depth", label: "Technical depth", description: "Demonstrates hands-on command of core stack." },
  { key: "code_quality", label: "Code & delivery quality", description: "Testing, maintainability, and edge-case awareness." },
  { key: "communication", label: "Communication", description: "Explains trade-offs clearly to team and clients." },
  { key: "ownership", label: "Ownership", description: "Follows through from task to verified release." },
];

export const SALES_MARKETING_EXAMPLE_PROMPT =
  'A shop owner says Instagram is enough. What would you ask before suggesting a website?';

export function defaultCriteriaForRole(
  title: string | null | undefined,
  department: string | null | undefined,
  custom?: unknown
): ScorecardCriterionDef[] {
  if (Array.isArray(custom) && custom.length > 0) {
    return custom
      .filter((c): c is ScorecardCriterionDef => Boolean(c && typeof c === "object" && "label" in c))
      .map((c, idx) => ({
        key: String(c.key || `criterion_${idx + 1}`),
        label: String(c.label),
        description: String(c.description || ""),
      }));
  }
  const combined = `${title || ""} ${department || ""}`.toLowerCase();
  if (/sales|marketing|growth|business dev|social/.test(combined)) {
    return SALES_MARKETING_CRITERIA;
  }
  return DEFAULT_ENGINEERING_CRITERIA;
}

export const EMAIL_TEMPLATES = {
  shortlist: {
    label: "Shortlist notification",
    subject: (role: string) => `Update on your ${role} application — PROLX`,
    body: (name: string, role: string, sender: string) =>
      `Hi ${name},\n\nThank you for applying for the ${role} position at PROLX. We have reviewed your application and shortlisted your profile for the next step.\n\nWe will follow up shortly with interview timing options.\n\nBest regards,\n${sender}\nPROLX Hiring Team`,
  },
  invitation: {
    label: "Interview invitation",
    subject: (role: string) => `Interview Invitation — ${role} at PROLX`,
    body: (name: string, role: string, sender: string, interview?: string) =>
      `Hi ${name},\n\nWe would like to invite you for an interview for the ${role} role at PROLX.${interview ? `\n\nScheduled details:\n${interview}` : ""}\n\nPlease reply to confirm your availability or let us know if you need an alternative slot.\n\nBest regards,\n${sender}\nPROLX Hiring Team`,
  },
  reminder: {
    label: "Interview reminder",
    subject: (role: string) => `Reminder: Upcoming ${role} Interview — PROLX`,
    body: (name: string, role: string, sender: string, interview?: string) =>
      `Hi ${name},\n\nThis is a friendly reminder about your upcoming interview for the ${role} position at PROLX.${interview ? `\n\nDetails:\n${interview}` : ""}\n\nLooking forward to speaking with you.\n\nBest regards,\n${sender}\nPROLX Hiring Team`,
  },
  reschedule: {
    label: "Interview reschedule",
    subject: (role: string) => `Rescheduled Interview — ${role} at PROLX`,
    body: (name: string, role: string, sender: string, interview?: string) =>
      `Hi ${name},\n\nWe have updated the schedule for your ${role} interview at PROLX.${interview ? `\n\nUpdated details:\n${interview}` : ""}\n\nPlease let us know if this updated time works for you.\n\nBest regards,\n${sender}\nPROLX Hiring Team`,
  },
  follow_up: {
    label: "Follow-up",
    subject: (role: string) => `Following up on your ${role} application — PROLX`,
    body: (name: string, role: string, sender: string) =>
      `Hi ${name},\n\nThank you for your time during our conversation about the ${role} opening at PROLX. We wanted to check in and share that your application remains under review.\n\nPlease let us know if you have any questions in the meantime.\n\nBest regards,\n${sender}\nPROLX Hiring Team`,
  },
  offer: {
    label: "Offer draft (requires human approval)",
    subject: (role: string) => `Offer Discussion — ${role} at PROLX`,
    body: (name: string, role: string, sender: string) =>
      `Hi ${name},\n\nWe are pleased to share that we would like to move forward with an offer for the ${role} position at PROLX.\n\nPlease reply with a good time to review the role details, start date, and formal documentation.\n\nBest regards,\n${sender}\nPROLX Hiring Team`,
  },
  rejection: {
    label: "Polite decline (requires human approval)",
    subject: (role: string) => `Update regarding your ${role} application — PROLX`,
    body: (name: string, role: string, sender: string) =>
      `Hi ${name},\n\nThank you for taking the time to apply for the ${role} position at PROLX and for sharing your background with us.\n\nAfter careful review, we will not be moving forward for this specific opening right now. We appreciate your interest in PROLX and encourage you to apply for future openings that match your skills.\n\nWishing you all the best,\n${sender}\nPROLX Hiring Team`,
  },
} as const;

export type EmailTemplateKey = keyof typeof EMAIL_TEMPLATES;

export function buildRecruitmentPath(
  grant: WorkspaceGrant,
  params: {
    tab?: RecruitmentTab;
    job?: string | null;
    stage?: string | null;
    app?: string | null;
    q?: string | null;
    page?: number | null;
    reviewer?: string | null;
    rating?: string | null;
    range?: string | null;
    type?: string | null;
  } = {}
): string {
  const base = workspacePath(grant, "recruitment");
  const url = new URL(base, "https://prolx.local");
  if (params.tab) url.searchParams.set("tab", params.tab);
  if (params.job) url.searchParams.set("job", params.job);
  if (params.stage) url.searchParams.set("stage", params.stage);
  if (params.app) url.searchParams.set("app", params.app);
  if (params.q) url.searchParams.set("q", params.q);
  if (params.page && params.page > 1) url.searchParams.set("page", String(params.page));
  if (params.reviewer) url.searchParams.set("reviewer", params.reviewer);
  if (params.rating) url.searchParams.set("rating", params.rating);
  if (params.range) url.searchParams.set("range", params.range);
  if (params.type) url.searchParams.set("type", params.type);
  return `${url.pathname}${url.search}`;
}
