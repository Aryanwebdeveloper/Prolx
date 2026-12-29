import { normalizeWhatsAppPhone, validateSafeHttpUrl } from "./recruitment";

export type FieldVisibilityState = "hidden" | "optional" | "required";

export type ApplicationFieldType =
  | "short_text"
  | "paragraph"
  | "email"
  | "phone"
  | "number"
  | "date"
  | "url"
  | "dropdown"
  | "radio"
  | "multi_select"
  | "checkbox"
  | "file";

export const FIELD_TYPE_LABELS: Record<ApplicationFieldType, string> = {
  short_text: "Short text",
  paragraph: "Paragraph",
  email: "Email",
  phone: "Phone / WhatsApp",
  number: "Number",
  date: "Date",
  url: "URL",
  dropdown: "Dropdown",
  radio: "Radio buttons",
  multi_select: "Multi-select",
  checkbox: "Checkbox",
  file: "Private file upload (PDF)",
};

export type FieldChoice = {
  id: string;
  label: string;
  value: string;
};

export type ApplicationFieldDef = {
  id: string;
  key: string;
  label: string;
  type: ApplicationFieldType;
  state: FieldVisibilityState;
  isStandard: boolean;
  hint?: string;
  placeholder?: string;
  choices?: FieldChoice[];
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  archived?: boolean;
};

export type ApplicationFormConfig = {
  schemaVersion: 1;
  fields: ApplicationFieldDef[];
};

export type AnswerSnapshotItem = {
  id: string;
  key: string;
  label: string;
  type: ApplicationFieldType;
  required: boolean;
  options?: string[];
  value: unknown;
  displayValue: string;
  answered: boolean;
};

export const STANDARD_FIELD_LIBRARY: ReadonlyArray<Omit<ApplicationFieldDef, "state">> = [
  { id: "std_full_name", key: "full_name", label: "Full name", type: "short_text", isStandard: true, placeholder: "Your full name", maxLength: 160 },
  { id: "std_email", key: "email", label: "Email address", type: "email", isStandard: true, placeholder: "you@example.com", maxLength: 254 },
  { id: "std_phone", key: "phone", label: "Phone / WhatsApp", type: "phone", isStandard: true, placeholder: "03XX XXXXXXX", hint: "Pakistani numbers like 03XXXXXXXXX are normalized to +92." },
  { id: "std_city", key: "city", label: "City", type: "short_text", isStandard: true, placeholder: "e.g. Abbottabad, Havelian, Islamabad", maxLength: 100 },
  { id: "std_education", key: "education", label: "Education", type: "short_text", isStandard: true, placeholder: "e.g. BS Computer Science, BBA", maxLength: 160 },
  { id: "std_university", key: "university", label: "University / Institute", type: "short_text", isStandard: true, placeholder: "e.g. AUST, COMSATS", maxLength: 160 },
  { id: "std_course_semester", key: "course_semester", label: "Course or semester", type: "short_text", isStandard: true, placeholder: "e.g. 6th Semester / Graduate", maxLength: 120 },
  { id: "std_skills", key: "skills", label: "Key skills", type: "paragraph", isStandard: true, placeholder: "List your most relevant skills...", maxLength: 2000 },
  { id: "std_experience", key: "experience", label: "Relevant experience", type: "paragraph", isStandard: true, placeholder: "Briefly summarize prior roles, freelance work, or projects...", maxLength: 3000 },
  { id: "std_cv", key: "cv", label: "CV / Resume (PDF)", type: "file", isStandard: true, hint: "PDF only, max 5 MB. Stored privately for hiring reviewers." },
  { id: "std_portfolio", key: "portfolio", label: "Portfolio or website URL", type: "url", isStandard: true, placeholder: "https://...", maxLength: 500 },
  { id: "std_linkedin", key: "linkedin", label: "LinkedIn profile URL", type: "url", isStandard: true, placeholder: "https://linkedin.com/in/...", maxLength: 500 },
  { id: "std_availability", key: "availability", label: "Availability", type: "short_text", isStandard: true, placeholder: "e.g. Full-time, Part-time, Immediate", maxLength: 160 },
  { id: "std_joining_date", key: "joining_date", label: "Earliest joining date", type: "date", isStandard: true },
  { id: "std_expected_comp", key: "expected_compensation", label: "Expected stipend or salary", type: "short_text", isStandard: true, placeholder: "e.g. PKR 30,000 / month", maxLength: 120 },
  {
    id: "std_work_mode",
    key: "work_mode",
    label: "Preferred work mode",
    type: "dropdown",
    isStandard: true,
    choices: [
      { id: "wm_onsite", label: "On-site", value: "on_site" },
      { id: "wm_hybrid", label: "Hybrid", value: "hybrid" },
      { id: "wm_remote", label: "Remote", value: "remote" },
    ],
  },
  { id: "std_motivation", key: "motivation", label: "Why are you interested in this role?", type: "paragraph", isStandard: true, placeholder: "Share relevant experience, projects, or skills you bring...", minLength: 10, maxLength: 6000 },
  { id: "std_additional_info", key: "additional_info", label: "Additional information", type: "paragraph", isStandard: true, placeholder: "Anything else you would like the hiring team to know...", maxLength: 3000 },
];

const LEGACY_STATES: Record<string, FieldVisibilityState> = {
  full_name: "required",
  email: "required",
  phone: "optional",
  portfolio: "optional",
  cv: "optional",
  motivation: "required",
};

/**
 * Legacy default form matching the existing pre-V5.1 public career application form:
 * full name, email, and motivation required; phone, portfolio, and CV optional; all other library fields hidden.
 */
export function buildLegacyDefaultFormConfig(): ApplicationFormConfig {
  return {
    schemaVersion: 1,
    fields: STANDARD_FIELD_LIBRARY.map((f) => ({
      ...f,
      choices: f.choices ? f.choices.map((c) => ({ ...c })) : undefined,
      state: LEGACY_STATES[f.key] ?? "hidden",
    })),
  };
}

/**
 * Optional editable preset: Sales & Marketing Internship.
 * Never applied automatically to existing published jobs — owner chooses explicitly.
 */
export function buildSalesMarketingPreset(): ApplicationFormConfig {
  const states: Record<string, FieldVisibilityState> = {
    full_name: "required",
    phone: "required",
    email: "optional",
    city: "optional",
    university: "optional",
    cv: "optional",
    portfolio: "optional",
  };

  const baseFields: ApplicationFieldDef[] = STANDARD_FIELD_LIBRARY.map((f) => ({
    ...f,
    choices: f.choices ? f.choices.map((c) => ({ ...c })) : undefined,
    state: states[f.key] ?? "hidden",
  }));

  const customQuestions: ApplicationFieldDef[] = [
    {
      id: "q_onsite_havelian",
      key: "onsite_havelian",
      label: "Can you work on-site in Havelian?",
      type: "radio",
      state: "required",
      isStandard: false,
      choices: [
        { id: "ch_yes", label: "Yes", value: "yes" },
        { id: "ch_no", label: "No", value: "no" },
        { id: "ch_discuss", label: "Let's discuss", value: "lets_discuss" },
      ],
    },
    {
      id: "q_when_start",
      key: "when_can_you_start",
      label: "When can you start?",
      type: "date",
      state: "optional",
      isStandard: false,
    },
  ];

  // Put visible fields first for clean owner UX, followed by hidden library fields
  const visible = [
    ...baseFields.filter((f) => f.state !== "hidden"),
    ...customQuestions,
  ];
  const hidden = baseFields.filter((f) => f.state === "hidden");

  return {
    schemaVersion: 1,
    fields: [...visible, ...hidden],
  };
}

/**
 * Resolves a job's persisted application_form_config, distinguishing legacy (NULL) from explicitly saved.
 */
export function resolveJobFormConfig(raw: unknown): {
  config: ApplicationFormConfig;
  isLegacyDefault: boolean;
} {
  if (
    raw &&
    typeof raw === "object" &&
    "fields" in raw &&
    Array.isArray((raw as { fields?: unknown }).fields) &&
    (raw as { fields: unknown[] }).fields.length > 0
  ) {
    const rawFields = (raw as { fields: ApplicationFieldDef[] }).fields;
    // Ensure all standard library fields exist in the builder list (missing ones default to hidden)
    const presentIds = new Set(rawFields.map((f) => f.id));
    const missingStd: ApplicationFieldDef[] = STANDARD_FIELD_LIBRARY.filter(
      (s) => !presentIds.has(s.id)
    ).map((s) => ({
      ...s,
      choices: s.choices ? s.choices.map((c) => ({ ...c })) : undefined,
      state: "hidden",
    }));
    return {
      config: {
        schemaVersion: 1,
        fields: [...rawFields, ...missingStd],
      },
      isLegacyDefault: false,
    };
  }
  return {
    config: buildLegacyDefaultFormConfig(),
    isLegacyDefault: true,
  };
}

const UNSAFE_HTML_RE = /<\s*script|javascript:|on[a-z]+\s*=|<\s*iframe/i;

export function validateFormConfig(config: ApplicationFormConfig): {
  valid: boolean;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!config || !Array.isArray(config.fields)) {
    return { valid: false, errors: ["Form configuration must contain a fields list."], warnings };
  }

  const seenIds = new Set<string>();
  const activeFields = config.fields.filter((f) => !f.archived);

  for (const f of activeFields) {
    if (!f.id || seenIds.has(f.id)) {
      errors.push(`Duplicate or missing field ID for "${f.label || "unnamed"}".`);
    }
    seenIds.add(f.id);

    const label = (f.label || "").trim();
    if (!label || label.length > 160) {
      errors.push(`Every field must have a label (1–160 characters).`);
    }
    if (UNSAFE_HTML_RE.test(label) || UNSAFE_HTML_RE.test(f.hint || "") || UNSAFE_HTML_RE.test(f.placeholder || "")) {
      errors.push(`Field "${label}" contains disallowed HTML or script content.`);
    }
    if (!["hidden", "optional", "required"].includes(f.state)) {
      errors.push(`Field "${label}" has an invalid visibility state.`);
    }
    if (f.minLength != null && f.maxLength != null && f.minLength > f.maxLength) {
      errors.push(`Field "${label}" has min length greater than max length.`);
    }
    if (f.min != null && f.max != null && f.min > f.max) {
      errors.push(`Field "${label}" has minimum value greater than maximum value.`);
    }

    if (["dropdown", "radio", "multi_select"].includes(f.type) && f.state !== "hidden") {
      const choices = (f.choices || []).filter((c) => c.label.trim().length > 0);
      if (choices.length === 0) {
        errors.push(`Choice field "${label}" must have at least one option.`);
      }
      const seenChoiceLabels = new Set<string>();
      for (const c of choices) {
        const norm = c.label.trim().toLowerCase();
        if (seenChoiceLabels.has(norm)) {
          errors.push(`Field "${label}" has duplicate option "${c.label}".`);
        }
        seenChoiceLabels.add(norm);
        if (UNSAFE_HTML_RE.test(c.label)) {
          errors.push(`Option "${c.label}" in "${label}" contains disallowed script/HTML.`);
        }
      }
    }
  }

  // Non-blocking owner warnings when contact channels are hidden
  const emailField = activeFields.find((f) => f.key === "email");
  const phoneField = activeFields.find((f) => f.key === "phone");
  const nameField = activeFields.find((f) => f.key === "full_name");

  if ((!emailField || emailField.state === "hidden") && (!phoneField || phoneField.state === "hidden")) {
    warnings.push(
      "Both Email and Phone/WhatsApp are hidden. Candidates will not receive acknowledgement emails and direct outreach buttons will be disabled."
    );
  } else if (!emailField || emailField.state === "hidden") {
    warnings.push("Email is hidden — automatic applicant acknowledgement emails will not be sent.");
  } else if (!phoneField || phoneField.state === "hidden") {
    warnings.push("Phone/WhatsApp is hidden — Open WhatsApp action will not be available for applicants.");
  }

  if (!nameField || nameField.state === "hidden") {
    warnings.push("Full name is hidden — submissions will be identified by their unique application reference (e.g. PLX-APP-...).");
  }

  const visibleCount = activeFields.filter((f) => f.state !== "hidden").length;
  if (visibleCount === 0) {
    errors.push("At least one field must be Optional or Required.");
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * Strips private/archived fields for public rendering so hidden fields are never sent to public browsers.
 */
export function getPublicFormFields(config: ApplicationFormConfig): ApplicationFieldDef[] {
  return config.fields.filter((f) => !f.archived && f.state !== "hidden");
}

export type ValidatedSubmission = {
  ok: boolean;
  fieldErrors: Record<string, string>;
  formError?: string;
  canonical: {
    name: string | null;
    email: string | null;
    phoneRaw: string | null;
    phoneE164: string | null;
    portfolio: string | null;
    motivation: string | null;
  };
  answersJson: Record<string, unknown>;
  answersSnapshot: AnswerSnapshotItem[];
};

/**
 * Shared server/client allowlisted validator.
 * - Rejects unknown field IDs and any values submitted for hidden/archived fields.
 * - Treats boolean false and numeric 0 as legitimate answered values.
 * - Produces canonical top-level contact values (nullable!) + immutable ordered answersSnapshot.
 */
export function validateApplicationAnswers(
  config: ApplicationFormConfig,
  rawAnswers: Record<string, unknown>,
  opts: {
    countryCode?: string;
    fileMetaByFieldId?: Record<string, { filename: string; path: string; mime: string; size: number } | null>;
  } = {}
): ValidatedSubmission {
  const fieldErrors: Record<string, string> = {};
  const visibleFields = getPublicFormFields(config);
  const visibleById = new Map(visibleFields.map((f) => [f.id, f]));
  const hiddenById = new Map(
    config.fields.filter((f) => f.archived || f.state === "hidden").map((f) => [f.id, f])
  );

  // Reject unknown keys and any values sent for hidden fields
  for (const [key, val] of Object.entries(rawAnswers)) {
    if (val === undefined || val === null || val === "") continue;
    if (hiddenById.has(key)) {
      return {
        ok: false,
        fieldErrors: {},
        formError: `Submission contains a value for a hidden field (${key}). Please refresh the form.`,
        canonical: { name: null, email: null, phoneRaw: null, phoneE164: null, portfolio: null, motivation: null },
        answersJson: {},
        answersSnapshot: [],
      };
    }
    if (!visibleById.has(key)) {
      return {
        ok: false,
        fieldErrors: {},
        formError: `Submission contains an unrecognized field (${key}). Please refresh the form.`,
        canonical: { name: null, email: null, phoneRaw: null, phoneE164: null, portfolio: null, motivation: null },
        answersJson: {},
        answersSnapshot: [],
      };
    }
  }

  const answersJson: Record<string, unknown> = {};
  const answersSnapshot: AnswerSnapshotItem[] = [];
  const canonical = {
    name: null as string | null,
    email: null as string | null,
    phoneRaw: null as string | null,
    phoneE164: null as string | null,
    portfolio: null as string | null,
    motivation: null as string | null,
  };

  const countryCode = opts.countryCode || "+92";
  const fileMeta = opts.fileMetaByFieldId || {};

  for (const field of visibleFields) {
    const required = field.state === "required";
    const raw = rawAnswers[field.id];
    let value: unknown = null;
    let displayValue = "";
    let answered = false;

    if (field.type === "file") {
      const meta = fileMeta[field.id] ?? null;
      if (meta) {
        value = { filename: meta.filename, path: meta.path, size: meta.size };
        displayValue = meta.filename;
        answered = true;
      } else if (required) {
        fieldErrors[field.id] = `${field.label} is required.`;
      }
    } else if (field.type === "checkbox") {
      // Legitimate false is valid when optional; required checkbox must be true
      const boolVal = raw === true || raw === "true" || raw === "on";
      const explicitFalse = raw === false || raw === "false";
      if (boolVal) {
        value = true;
        displayValue = "Yes";
        answered = true;
      } else if (explicitFalse) {
        value = false;
        displayValue = "No";
        answered = true;
        if (required) fieldErrors[field.id] = `${field.label} must be confirmed.`;
      } else if (required) {
        fieldErrors[field.id] = `${field.label} must be confirmed.`;
      }
    } else if (field.type === "number") {
      const str = raw === undefined || raw === null ? "" : String(raw).trim();
      if (str !== "") {
        const num = Number(str);
        if (Number.isNaN(num)) {
          fieldErrors[field.id] = `${field.label} must be a valid number.`;
        } else {
          if (field.min != null && num < field.min) {
            fieldErrors[field.id] = `${field.label} must be at least ${field.min}.`;
          } else if (field.max != null && num > field.max) {
            fieldErrors[field.id] = `${field.label} must be at most ${field.max}.`;
          }
          value = num; // Preserves legitimate 0!
          displayValue = String(num);
          answered = true;
        }
      } else if (required) {
        fieldErrors[field.id] = `${field.label} is required.`;
      }
    } else if (field.type === "multi_select") {
      const arr = Array.isArray(raw)
        ? raw.map((v) => String(v).trim()).filter(Boolean)
        : typeof raw === "string" && raw.trim()
          ? raw.split(",").map((v) => v.trim()).filter(Boolean)
          : [];
      const allowed = new Map((field.choices || []).map((c) => [c.value, c.label]));
      if (arr.length > 0) {
        const invalid = arr.find((v) => !allowed.has(v));
        if (invalid) {
          fieldErrors[field.id] = `Invalid choice selected for ${field.label}.`;
        } else {
          value = arr;
          displayValue = arr.map((v) => allowed.get(v) || v).join(", ");
          answered = true;
        }
      } else if (required) {
        fieldErrors[field.id] = `Select at least one option for ${field.label}.`;
      }
    } else if (field.type === "dropdown" || field.type === "radio") {
      const str = raw === undefined || raw === null ? "" : String(raw).trim();
      const allowed = new Map((field.choices || []).map((c) => [c.value, c.label]));
      if (str) {
        if (!allowed.has(str)) {
          fieldErrors[field.id] = `Invalid selection for ${field.label}.`;
        } else {
          value = str;
          displayValue = allowed.get(str) || str;
          answered = true;
        }
      } else if (required) {
        fieldErrors[field.id] = `${field.label} is required.`;
      }
    } else if (field.type === "email") {
      const str = raw === undefined || raw === null ? "" : String(raw).trim().toLowerCase();
      if (str) {
        if (str.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
          fieldErrors[field.id] = `Please enter a valid email address.`;
        } else {
          value = str;
          displayValue = str;
          answered = true;
          if (field.key === "email") canonical.email = str;
        }
      } else if (required) {
        fieldErrors[field.id] = `${field.label} is required.`;
      }
    } else if (field.type === "phone") {
      const str = raw === undefined || raw === null ? "" : String(raw).trim();
      if (str) {
        const norm = normalizeWhatsAppPhone(str, countryCode);
        if (!norm.valid || !norm.e164) {
          fieldErrors[field.id] = `Please enter a valid phone/WhatsApp number (e.g. 03XXXXXXXXX).`;
        } else {
          value = norm.e164;
          displayValue = norm.e164;
          answered = true;
          if (field.key === "phone") {
            canonical.phoneRaw = str;
            canonical.phoneE164 = norm.e164;
          }
        }
      } else if (required) {
        fieldErrors[field.id] = `${field.label} is required.`;
      }
    } else if (field.type === "url") {
      const str = raw === undefined || raw === null ? "" : String(raw).trim();
      if (str) {
        const check = validateSafeHttpUrl(str);
        if (!check.valid || !check.url) {
          fieldErrors[field.id] = `${field.label} must start with https:// or http://.`;
        } else {
          value = check.url;
          displayValue = check.url;
          answered = true;
          if (field.key === "portfolio" || (!canonical.portfolio && field.key === "linkedin")) {
            canonical.portfolio = check.url;
          }
        }
      } else if (required) {
        fieldErrors[field.id] = `${field.label} is required.`;
      }
    } else if (field.type === "date") {
      const str = raw === undefined || raw === null ? "" : String(raw).trim();
      if (str) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
          fieldErrors[field.id] = `Please select a valid date for ${field.label}.`;
        } else {
          value = str;
          displayValue = str;
          answered = true;
        }
      } else if (required) {
        fieldErrors[field.id] = `${field.label} is required.`;
      }
    } else {
      // short_text | paragraph
      const str = raw === undefined || raw === null ? "" : String(raw).trim();
      if (str) {
        if (field.minLength != null && str.length < field.minLength) {
          fieldErrors[field.id] = `${field.label} must be at least ${field.minLength} characters.`;
        } else if (field.maxLength != null && str.length > field.maxLength) {
          fieldErrors[field.id] = `${field.label} must be at most ${field.maxLength} characters.`;
        } else {
          value = str;
          displayValue = str;
          answered = true;
          if (field.key === "full_name") canonical.name = str;
          if (field.key === "motivation") canonical.motivation = str;
        }
      } else if (required) {
        fieldErrors[field.id] = `${field.label} is required.`;
      }
    }

    if (answered) {
      answersJson[field.id] = value;
    }

    answersSnapshot.push({
      id: field.id,
      key: field.key,
      label: field.label,
      type: field.type,
      required,
      options: field.choices ? field.choices.map((c) => c.label) : undefined,
      value: answered ? value : null,
      displayValue: answered ? displayValue : "",
      answered,
    });
  }

  return {
    ok: Object.keys(fieldErrors).length === 0,
    fieldErrors,
    canonical,
    answersJson,
    answersSnapshot,
  };
}
