export type StampVariant = "red" | "teal" | "seal";
export type StampMode = "auto" | StampVariant | "none";

export const OFFICIAL_STAMP_PATHS: Record<StampVariant, string> = {
  red: "/ChatGPT Image Dec 3, 2026, 04_43_20 PM-3.png",
  teal: "/ChatGPT Image Dec 3, 2026, 04_43_19 PM-2.png",
  seal: "/ChatGPT Image Dec 3, 2026, 04_43_18 PM-1.png",
};

export const STAMP_LABELS: Record<StampVariant, string> = {
  red: "Red Disciplinary Stamp",
  teal: "Teal Official HR Stamp",
  seal: "Full-Color Official Corporate Seal",
};

const RED_STAMP_TYPES = new Set([
  "warning_letter",
  "first_written_warning",
  "final_written_warning",
  "termination_letter",
  "show_cause_notice",
  "disciplinary_notice",
  "disciplinary_meeting_notice",
  "performance_improvement_notice",
]);

const SEAL_STAMP_TYPES = new Set([
  "partnership_agreement",
  "business_collaboration_mou",
  "company_experience_capability",
  "revenue_sharing_agreement",
  "profit_sharing_agreement",
  "independent_contractor_agreement",
  "project_based_agreement",
  "consultancy_retainer_agreement",
  "deferred_fee_agreement",
  "nda_agreement",
  "ip_assignment_agreement",
  "software_development_agreement",
  "client_proposal_letter",
  "authorization_letter",
  "project_completion_letter",
  "custom",
]);

const SEAL_CATEGORIES = new Set(["commercial", "engagement", "confidentiality", "general"]);

/**
 * Automatically selects the appropriate official Prolx Limited stamp
 * based on document type and category, unless overridden by admin settings.
 */
export function selectStampVariant(
  letterType: string,
  category?: string,
  mode: StampMode = "auto"
): StampVariant | null {
  if (mode === "none") return null;
  if (mode === "red" || mode === "teal" || mode === "seal") return mode;

  if (RED_STAMP_TYPES.has(letterType)) return "red";
  if (letterType === "relieving_letter") return "teal";
  if (category === "disciplinary") return "red";

  if (SEAL_STAMP_TYPES.has(letterType) || (category && SEAL_CATEGORIES.has(category))) {
    return "seal";
  }

  return "teal";
}

export function resolveStampUrl(
  variant: StampVariant | null,
  overrides?: {
    stamp_red_url?: string | null;
    stamp_teal_url?: string | null;
    stamp_seal_url?: string | null;
  }
): string | null {
  if (!variant) return null;
  if (variant === "red") return overrides?.stamp_red_url || OFFICIAL_STAMP_PATHS.red;
  if (variant === "teal") return overrides?.stamp_teal_url || OFFICIAL_STAMP_PATHS.teal;
  return overrides?.stamp_seal_url || OFFICIAL_STAMP_PATHS.seal;
}

