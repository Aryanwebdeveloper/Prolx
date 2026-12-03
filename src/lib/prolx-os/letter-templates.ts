export type LetterCategory =
  | "recruitment"
  | "internship"
  | "employment"
  | "engagement"
  | "commercial"
  | "experience"
  | "hr_admin"
  | "confidentiality"
  | "disciplinary"
  | "general";

export type TemplateFieldType = "text" | "date" | "number" | "textarea" | "select" | "email";

export interface TemplateFieldDef {
  key: string;
  label: string;
  type: TemplateFieldType;
  required?: boolean;
  placeholder?: string;
  options?: string[];
  defaultValue?: string;
}

export type DocumentLayoutVariant =
  | "recruitment"
  | "experience"
  | "agreement"
  | "hr_notice"
  | "correspondence"
  | "financial";

export interface LetterTemplateDef {
  key: string;
  name: string;
  category: LetterCategory;
  layoutVariant?: DocumentLayoutVariant;
  description: string;
  referencePrefix: string;
  isRestricted?: boolean;
  requiresCeoApproval?: boolean;
  allowedRoles: string[];
  verificationLevel: "public" | "restricted";
  fields: TemplateFieldDef[];
  conditionalSections?: { key: string; label: string; defaultEnabled?: boolean; clause: string }[];
  renderBody: (content: Record<string, string>, recipientName: string, companyLegalName: string) => string[];
}

export const LETTER_CATEGORY_LABELS: Record<LetterCategory, string> = {
  recruitment: "Recruitment & Interviews",
  internship: "Internships & Training",
  employment: "Employment Contracts",
  engagement: "Contractors & Freelance",
  commercial: "Revenue, Profit & Partnerships",
  experience: "Experience & Verification",
  hr_admin: "HR Administration",
  confidentiality: "Confidentiality & Engineering",
  disciplinary: "Disciplinary & Separation",
  general: "General & Client Correspondence",
};

export function calculateServiceDuration(startDate?: string, endDate?: string): string {
  if (!startDate) return "";
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = endDate ? new Date(`${endDate}T00:00:00Z`) : new Date();
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return "";

  let years = end.getUTCFullYear() - start.getUTCFullYear();
  let months = end.getUTCMonth() - start.getUTCMonth();
  let days = end.getUTCDate() - start.getUTCDate();

  if (days < 0) {
    months -= 1;
    const prevMonth = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0));
    days += prevMonth.getUTCDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const parts: string[] = [];
  if (years > 0) parts.push(`${years} year${years > 1 ? "s" : ""}`);
  if (months > 0) parts.push(`${months} month${months > 1 ? "s" : ""}`);
  if (days > 0 || parts.length === 0) parts.push(`${days} day${days !== 1 ? "s" : ""}`);
  return parts.join(", ");
}

const val = (c: Record<string, string>, key: string, fallback = "—") => {
  const v = c[key];
  return v && String(v).trim() ? String(v).trim() : fallback;
};

const dateField: TemplateFieldDef = { key: "date", label: "Issue / Letter Date", type: "date", required: true };
const posField: TemplateFieldDef = { key: "position", label: "Position / Role", type: "text", required: true };
const deptField: TemplateFieldDef = { key: "department", label: "Department", type: "text" };
const notesField: TemplateFieldDef = { key: "extra_notes", label: "Additional Terms / Remarks", type: "textarea" };

export const LETTER_TEMPLATES: LetterTemplateDef[] = [
  // ─── RECRUITMENT & EMPLOYMENT ───
  {
    key: "offer_letter",
    name: "Full-Time Job Offer Letter",
    category: "recruitment",
    description: "Formal job offer with role, compensation, start date, and acceptance terms.",
    referencePrefix: "PLX-HR-OFF",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      posField,
      deptField,
      { key: "salary", label: "Monthly Compensation (PKR)", type: "text", required: true },
      { key: "start_date", label: "Proposed Start Date", type: "date", required: true },
      { key: "probation_months", label: "Probation Period (Months)", type: "number" },
      { key: "office_location", label: "Work Location", type: "text" },
      { key: "reporting_to", label: "Reporting Manager", type: "text" },
      { key: "acceptance_deadline", label: "Acceptance Deadline", type: "date" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `We are pleased to extend an offer of employment for the position of ${val(c, "position")} in the ${val(c, "department", "Operations")} department at ${co}.`,
      `Your proposed start date is ${val(c, "start_date")}, reporting to ${val(c, "reporting_to", "Management")} at our ${val(c, "office_location", "Head Office")} location.`,
      `Compensation: PKR ${val(c, "salary")} per month, subject to applicable statutory deductions and company payroll policy. Probation period: ${val(c, "probation_months", "3")} month(s).`,
      c.acceptance_deadline ? `Please confirm your acceptance of this offer in writing by ${c.acceptance_deadline}.` : "",
      c.extra_notes ? `Additional Terms: ${c.extra_notes}` : "",
    ],
  },
  {
    key: "part_time_offer_letter",
    name: "Part-Time Job Offer Letter",
    category: "recruitment",
    description: "Offer letter for part-time employment with defined weekly schedule and pay.",
    referencePrefix: "PLX-HR-OFF",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      posField,
      deptField,
      { key: "working_schedule", label: "Working Schedule (Days/Hours)", type: "text", required: true },
      { key: "salary", label: "Compensation & Payment Frequency", type: "text", required: true },
      { key: "start_date", label: "Start Date", type: "date", required: true },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `${co} is pleased to offer you a part-time position as ${val(c, "position")} (${val(c, "department", "General")}), commencing on ${val(c, "start_date")}.`,
      `Agreed Working Schedule: ${val(c, "working_schedule")}. Compensation: ${val(c, "salary")}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "interview_invitation",
    name: "Interview Invitation Letter",
    category: "recruitment",
    description: "Invite a shortlisted candidate for a technical or HR interview.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive", "management"],
    verificationLevel: "public",
    fields: [
      dateField,
      posField,
      { key: "interview_date", label: "Interview Date & Time", type: "text", required: true },
      { key: "interview_mode", label: "Mode / Location", type: "select", options: ["Online (Video Call)", "In-Office", "Phone Screening"], required: true },
      { key: "interviewer", label: "Interview Panel / Contact", type: "text" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `Thank you for your application for the role of ${val(c, "position")} at ${co}. We are pleased to invite you to an interview scheduled for ${val(c, "interview_date")} (${val(c, "interview_mode")}).`,
      c.interviewer ? `You will be meeting with ${c.interviewer}.` : "",
      c.extra_notes || "Please reply to confirm your availability.",
    ],
  },
  {
    key: "candidate_selection",
    name: "Candidate Selection Letter",
    category: "recruitment",
    description: "Notify a candidate of selection prior to formal contract issuance.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [dateField, posField, deptField, { key: "next_steps", label: "Next Steps / Onboarding Info", type: "textarea" }],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `Following your recent interviews with ${co}, we are delighted to inform you that you have been selected for the ${val(c, "position")} role in ${val(c, "department", "our team")}.`,
      val(c, "next_steps", "Our HR team will shortly share your formal offer and onboarding documentation."),
    ],
  },
  {
    key: "candidate_rejection",
    name: "Candidate Rejection Letter",
    category: "recruitment",
    description: "Respectful, professional notice to an unsuccessful candidate.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [dateField, posField, notesField],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `Thank you for taking the time to interview for the ${val(c, "position")} position at ${co}. After careful consideration, we have decided to move forward with another candidate at this time.`,
      c.extra_notes || "We appreciate your interest in Prolx Limited and wish you every success in your career.",
    ],
  },
  {
    key: "appointment_letter",
    name: "Appointment Letter",
    category: "employment",
    description: "Official appointment confirmation with employment classification and joining date.",
    referencePrefix: "PLX-HR-APP",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      posField,
      deptField,
      { key: "joining_date", label: "Joining Date", type: "date", required: true },
      { key: "employment_type", label: "Employment Type", type: "select", options: ["Full-time", "Part-time", "Fixed-Term", "Probationary"], required: true },
      { key: "salary", label: "Monthly Salary (PKR)", type: "text" },
      { key: "notice_period", label: "Notice Period", type: "text" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `Further to your acceptance of our offer, ${co} hereby appoints you as ${val(c, "position")} (${val(c, "employment_type")}) in the ${val(c, "department", "Operations")} department effective ${val(c, "joining_date")}.`,
      c.salary ? `Your monthly gross compensation is PKR ${c.salary}.` : "",
      c.notice_period ? `Notice period for separation is ${c.notice_period}.` : "",
      c.extra_notes || "",
    ],
  },
  {
    key: "full_time_employment_agreement",
    name: "Full-Time Employment Agreement",
    category: "employment",
    description: "Binding full-time employment contract requiring Executive/CEO approval.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      posField,
      deptField,
      { key: "joining_date", label: "Commencement Date", type: "date", required: true },
      { key: "salary", label: "Compensation & Payment Frequency", type: "text", required: true },
      { key: "working_schedule", label: "Working Hours / Schedule", type: "text", required: true },
      { key: "probation_months", label: "Probation Period", type: "text" },
      { key: "notice_period", label: "Notice Period", type: "text", required: true },
      { key: "responsibilities", label: "Core Responsibilities", type: "textarea" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `This Employment Agreement is entered into on ${val(c, "date")} between ${co} ("Employer") and ${name} ("Employee").`,
      `1. Position & Duties: Employee is engaged as ${val(c, "position")} in ${val(c, "department", "the Company")}, commencing ${val(c, "joining_date")}. ${val(c, "responsibilities", "")}`,
      `2. Schedule & Compensation: Working schedule is ${val(c, "working_schedule")}. Compensation is ${val(c, "salary")}.`,
      `3. Probation & Termination: Probation period is ${val(c, "probation_months", "3 months")}. Either party may terminate by providing ${val(c, "notice_period")} written notice.`,
      `4. Confidentiality & IP: All work product created during employment belongs to ${co}, and Employee agrees to maintain strict confidentiality.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "fixed_term_employment_contract",
    name: "Fixed-Term Employment Contract",
    category: "employment",
    description: "Fixed-duration employment contract with explicit start and end dates.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      posField,
      { key: "start_date", label: "Contract Start Date", type: "date", required: true },
      { key: "end_date", label: "Contract End Date", type: "date", required: true },
      { key: "salary", label: "Compensation", type: "text", required: true },
      { key: "notice_period", label: "Early Termination Notice", type: "text" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `This Fixed-Term Employment Contract is made on ${val(c, "date")} between ${co} and ${name} for the role of ${val(c, "position")}.`,
      `Term: ${val(c, "start_date")} through ${val(c, "end_date")}. Compensation: ${val(c, "salary")}.`,
      c.notice_period ? `Early termination notice: ${c.notice_period}.` : "",
      c.extra_notes || "",
    ],
  },
  {
    key: "probation_confirmation",
    name: "Probation Confirmation Letter",
    category: "employment",
    description: "Confirm successful completion of probationary period.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [dateField, posField, deptField, { key: "effective_date", label: "Confirmation Effective Date", type: "date", required: true }, notesField],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `Following a review of your performance during your probationary period at ${co}, we are pleased to confirm your permanent appointment as ${val(c, "position")} effective ${val(c, "effective_date")}.`,
      c.extra_notes || "We look forward to your continued contribution and growth with Prolx Limited.",
    ],
  },

  // ─── INTERNSHIP & TRAINING ───
  {
    key: "internship_letter",
    name: "Internship Offer Letter",
    category: "internship",
    description: "Structured supervised internship offer with learning objectives and mentor.",
    referencePrefix: "PLX-INT",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [
      dateField,
      posField,
      deptField,
      { key: "duration", label: "Duration (e.g. 3 Months)", type: "text", required: true },
      { key: "start_date", label: "Start Date", type: "date", required: true },
      { key: "end_date", label: "End Date", type: "date" },
      { key: "mentor_name", label: "Assigned Supervisor / Mentor", type: "text" },
      { key: "learning_objectives", label: "Learning Objectives", type: "textarea" },
      { key: "working_hours", label: "Training Schedule", type: "text" },
      { key: "office_location", label: "Work Arrangement", type: "text" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `${co} is pleased to offer you an internship opportunity as ${val(c, "position")} in the ${val(c, "department", "Engineering")} department for a duration of ${val(c, "duration")} (${val(c, "start_date")} to ${val(c, "end_date", "completion")}).`,
      `Supervisor: ${val(c, "mentor_name", "Department Lead")} · Schedule: ${val(c, "working_hours", "Standard office hours")} · Location: ${val(c, "office_location", "Hybrid/Office")}.`,
      c.learning_objectives ? `Learning Objectives: ${c.learning_objectives}` : "",
      `Note: This internship is a supervised learning engagement and does not constitute a guarantee of future permanent employment.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "paid_internship_letter",
    name: "Paid Internship Offer Letter",
    category: "internship",
    description: "Paid internship offer specifying stipend, payment schedule, and supervision.",
    referencePrefix: "PLX-INT",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      posField,
      deptField,
      { key: "duration", label: "Duration", type: "text", required: true },
      { key: "start_date", label: "Start Date", type: "date", required: true },
      { key: "end_date", label: "End Date", type: "date" },
      { key: "stipend", label: "Monthly Stipend (PKR)", type: "text", required: true },
      { key: "payment_schedule", label: "Payment Schedule", type: "select", options: ["Monthly", "Bi-weekly", "Upon Completion"] },
      { key: "mentor_name", label: "Supervisor / Mentor", type: "text" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `We are pleased to offer you a Paid Internship as ${val(c, "position")} at ${co} for ${val(c, "duration")} starting ${val(c, "start_date")}.`,
      `Stipend: PKR ${val(c, "stipend")} (${val(c, "payment_schedule", "Monthly")}). Assigned Supervisor: ${val(c, "mentor_name", "Department Lead")}.`,
      `Completion of the internship does not automatically promise future employment.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "unpaid_training_agreement",
    name: "Unpaid Training / Internship Agreement",
    category: "internship",
    description: "Supervised educational training arrangement (requires management/legal review).",
    referencePrefix: "PLX-INT",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      posField,
      { key: "start_date", label: "Start Date", type: "date", required: true },
      { key: "end_date", label: "End Date", type: "date", required: true },
      { key: "mentor_name", label: "Assigned Mentor", type: "text", required: true },
      { key: "learning_objectives", label: "Structured Learning Objectives", type: "textarea", required: true },
      { key: "evaluation_criteria", label: "Evaluation & Completion Criteria", type: "textarea" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `This Supervised Training Agreement is made on ${val(c, "date")} between ${co} and ${name} (${val(c, "position")}).`,
      `Period: ${val(c, "start_date")} to ${val(c, "end_date")}. Supervisor: ${val(c, "mentor_name")}.`,
      `Educational Purpose: This is a genuine supervised learning engagement focused on: ${val(c, "learning_objectives")}. It is not an employment contract and does not substitute for productive employee roles.`,
      c.evaluation_criteria ? `Evaluation Criteria: ${c.evaluation_criteria}` : "",
      c.extra_notes || "",
    ],
  },
  {
    key: "internship_completion",
    name: "Internship Completion Letter",
    category: "internship",
    description: "Verify successful completion of an internship program.",
    referencePrefix: "PLX-INT",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [
      dateField,
      posField,
      deptField,
      { key: "start_date", label: "Start Date", type: "date", required: true },
      { key: "end_date", label: "Completion Date", type: "date", required: true },
      { key: "projects_completed", label: "Verified Projects / Learning Areas", type: "textarea" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `To Whom It May Concern,`,
      `This is to certify that ${name} successfully completed an internship as ${val(c, "position")} in the ${val(c, "department", "Technology")} department at ${co} from ${val(c, "start_date")} to ${val(c, "end_date")}.`,
      c.projects_completed ? `During this period, ${name} contributed to: ${c.projects_completed}.` : "",
      c.extra_notes || "We wish them continued success in their professional endeavors.",
    ],
  },

  // ─── ENGAGEMENT & COMMERCIAL ───
  {
    key: "independent_contractor_agreement",
    name: "Independent Contractor Agreement",
    category: "engagement",
    description: "Project-based or retainer independent contractor agreement with IP & payment terms.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["hr", "executive", "management"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      { key: "project_scope", label: "Project Scope & Deliverables", type: "textarea", required: true },
      { key: "compensation_model", label: "Compensation Model", type: "select", options: ["Fixed Project Fee", "Milestone-Based Payment", "Hourly Compensation", "Daily Compensation", "Fixed Monthly Retainer"], required: true },
      { key: "fee", label: "Agreed Fee / Rate & Payment Due Date", type: "text", required: true },
      { key: "start_date", label: "Start Date", type: "date", required: true },
      { key: "end_date", label: "Completion / Term Date", type: "date" },
      { key: "revision_terms", label: "Revision & Acceptance Terms", type: "textarea" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `This Independent Contractor Agreement is executed on ${val(c, "date")} between ${co} ("Client") and ${name} ("Contractor").`,
      `1. Scope & Deliverables: ${val(c, "project_scope")}. Term: ${val(c, "start_date")} to ${val(c, "end_date", "Project Completion")}.`,
      `2. Compensation (${val(c, "compensation_model")}): ${val(c, "fee")}.`,
      c.revision_terms ? `3. Acceptance & Revisions: ${c.revision_terms}` : "",
      `4. Independent Status & IP: Contractor acts as an independent contractor, not an employee. Upon full payment, agreed deliverables IP transfers to ${co}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "deferred_fee_agreement",
    name: "Deferred Fee Agreement",
    category: "engagement",
    description: "Legally reviewed deferred compensation agreement with explicit payable amount & deadline.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["executive", "finance"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      { key: "project_scope", label: "Covered Services / Deliverables", type: "textarea", required: true },
      { key: "payable_amount", label: "Agreed Payable Amount / Calculation Basis", type: "text", required: true },
      { key: "payment_trigger", label: "Explicit Payment Trigger", type: "text", required: true },
      { key: "payment_deadline", label: "Defined Payment Deadline", type: "date", required: true },
      { key: "termination_treatment", label: "Treatment of Completed Work on Termination", type: "textarea", required: true },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `This Deferred Fee Agreement is entered into on ${val(c, "date")} between ${co} and ${name} (subject to legal and executive review).`,
      `1. Services: ${val(c, "project_scope")}.`,
      `2. Agreed Deferred Amount: ${val(c, "payable_amount")}. Payment Trigger: ${val(c, "payment_trigger")}. Absolute Payment Deadline: ${val(c, "payment_deadline")}.`,
      `3. Completed Work & Termination: ${val(c, "termination_treatment")}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "revenue_sharing_agreement",
    name: "Revenue Sharing Agreement",
    category: "commercial",
    description: "Commercial revenue-sharing agreement (does NOT grant equity or shareholding).",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      { key: "revenue_source", label: "Relevant Project / Revenue Source", type: "text", required: true },
      { key: "revenue_percentage", label: "Revenue Share Percentage (%)", type: "text", required: true },
      { key: "collected_definition", label: "Definition of Collected Revenue & Refund Treatment", type: "textarea", required: true },
      { key: "payment_schedule", label: "Reporting & Payment Schedule", type: "text", required: true },
      { key: "duration", label: "Agreement Duration & Termination", type: "text", required: true },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `This Revenue Sharing Agreement is made on ${val(c, "date")} between ${co} and ${name}.`,
      `1. Revenue Source & Share: ${val(c, "revenue_percentage")} of collected revenue from "${val(c, "revenue_source")}".`,
      `2. Calculation & Refunds: ${val(c, "collected_definition")}.`,
      `3. Accounting & Schedule: ${val(c, "payment_schedule")}. Duration: ${val(c, "duration")}.`,
      `4. No Equity Grant: This agreement is strictly a commercial revenue-sharing arrangement and does not grant any shareholding, equity ownership, or voting rights in ${co}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "profit_sharing_agreement",
    name: "Profit Sharing Agreement",
    category: "commercial",
    description: "Net profit-sharing agreement defining permitted expenses & accounting (no equity).",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      { key: "project_name", label: "Covered Venture / Project", type: "text", required: true },
      { key: "profit_percentage", label: "Net Profit Share (%)", type: "text", required: true },
      { key: "permitted_expenses", label: "Permitted Expenses & Cost Deductions", type: "textarea", required: true },
      { key: "distribution_frequency", label: "Accounting & Distribution Frequency", type: "text", required: true },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `This Profit Sharing Agreement is entered into on ${val(c, "date")} between ${co} and ${name} for "${val(c, "project_name")}".`,
      `1. Net Profit Share: ${val(c, "profit_percentage")}. Distribution Frequency: ${val(c, "distribution_frequency")}.`,
      `2. Net Profit & Permitted Deductions: ${val(c, "permitted_expenses")}.`,
      `3. No Shareholding: Profit sharing under this agreement does not confer equity ownership or corporate partnership status unless executed in a separate shareholders' agreement.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "business_collaboration_mou",
    name: "Business Collaboration MoU",
    category: "commercial",
    description: "Memorandum of Understanding for commercial or technical collaboration.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["executive", "management"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      { key: "responsibilities", label: "Parties' Responsibilities & Contributions", type: "textarea", required: true },
      { key: "financial_terms", label: "Financial Arrangements", type: "textarea" },
      { key: "ip_terms", label: "Intellectual Property & Confidentiality", type: "textarea" },
      { key: "duration", label: "Duration & Exit Terms", type: "text", required: true },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `This Memorandum of Understanding (MoU) is executed on ${val(c, "date")} between ${co} and ${name}.`,
      `1. Responsibilities: ${val(c, "responsibilities")}.`,
      c.financial_terms ? `2. Financial Arrangements: ${c.financial_terms}` : "",
      c.ip_terms ? `3. Intellectual Property: ${c.ip_terms}` : "",
      `4. Duration & Exit: ${val(c, "duration")}.`,
      c.extra_notes || "",
    ],
  },

  // ─── EXPERIENCE & SERVICE VERIFICATION ───
  {
    key: "experience_letter",
    name: "Employee Experience Letter",
    category: "experience",
    description: "Verified employment experience letter with automatic service duration calculation.",
    referencePrefix: "PLX-EXP",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [
      dateField,
      posField,
      deptField,
      { key: "joining_date", label: "Verified Joining Date", type: "date", required: true },
      { key: "leaving_date", label: "Verified Last Working Date (blank if active)", type: "date" },
      { key: "responsibilities", label: "Verified Responsibilities & Technologies", type: "textarea" },
      { key: "performance", label: "Authorized Performance Remarks", type: "select", options: ["Excellent", "Very Good", "Good", "Satisfactory"] },
      notesField,
    ],
    renderBody: (c, name, co) => {
      const dur = calculateServiceDuration(c.joining_date, c.leaving_date);
      const statusText = c.leaving_date
        ? `from ${c.joining_date} to ${c.leaving_date}${dur ? ` (${dur})` : ""}`
        : `since ${val(c, "joining_date")}${dur ? ` (${dur} to date)` : ""} and is currently employed`;
      return [
        `To Whom It May Concern,`,
        `This is to certify that ${name} has served at ${co} as ${val(c, "position")} in the ${val(c, "department", "Operations")} department ${statusText}.`,
        c.responsibilities ? `Key Responsibilities & Contributions: ${c.responsibilities}.` : "",
        c.performance ? `During this tenure, their conduct and performance were found to be ${c.performance}.` : "",
        c.extra_notes || "We wish them every success in their future endeavors.",
      ];
    },
  },
  {
    key: "employment_verification",
    name: "Employment Verification Letter",
    category: "experience",
    description: "Confirm current active employment status and designation.",
    referencePrefix: "PLX-EXP",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [dateField, posField, deptField, { key: "joining_date", label: "Joining Date", type: "date", required: true }, notesField],
    renderBody: (c, name, co) => [
      `To Whom It May Concern,`,
      `This letter verifies that ${name} is currently employed with ${co} as ${val(c, "position")} (${val(c, "department", "Staff")}) since ${val(c, "joining_date")}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "company_experience_capability",
    name: "Company Experience & Capability Letter",
    category: "experience",
    description: "Describe verified organizational capabilities and completed company projects.",
    referencePrefix: "PLX-EXP",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["executive", "management"],
    verificationLevel: "public",
    fields: [
      dateField,
      { key: "commencement_info", label: "Verified Commencement / Incorporation Info", type: "text", required: true },
      { key: "business_activities", label: "Core Business Activities & Services", type: "textarea", required: true },
      { key: "completed_projects", label: "Verified Completed Projects & References", type: "textarea", required: true },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `This document outlines the verified corporate capability and experience of ${co} (${val(c, "commencement_info")}).`,
      `Core Services & Technical Expertise: ${val(c, "business_activities")}.`,
      `Verified Project Experience: ${val(c, "completed_projects")}.`,
      c.extra_notes || "",
    ],
  },

  // ─── HR ADMINISTRATION ───
  {
    key: "salary_certificate",
    name: "Salary Certificate",
    category: "hr_admin",
    description: "Official salary certification for banking, visa, or verification purposes.",
    referencePrefix: "LTR",
    isRestricted: true,
    allowedRoles: ["hr", "finance", "executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      posField,
      deptField,
      { key: "salary", label: "Monthly Gross Salary (PKR)", type: "text", required: true },
      { key: "month_year", label: "For Period (Month/Year)", type: "text", required: true },
      { key: "bank_name", label: "Bank Name (Optional)", type: "text" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `To Whom It May Concern,`,
      `This is to certify that ${name} is employed at ${co} as ${val(c, "position")} (${val(c, "department", "Operations")}) and draws a monthly gross salary of PKR ${val(c, "salary")} for ${val(c, "month_year")}.`,
      c.bank_name ? `Salary is disbursed through ${c.bank_name}.` : "",
      c.extra_notes || "This certificate is issued upon the employee's request without financial liability on the company.",
    ],
  },
  {
    key: "promotion_letter",
    name: "Promotion / Increment Letter",
    category: "hr_admin",
    description: "Formal notice of role promotion and/or compensation revision.",
    referencePrefix: "LTR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      { key: "current_position", label: "Current Position", type: "text", required: true },
      { key: "new_position", label: "New Position", type: "text", required: true },
      deptField,
      { key: "effective_date", label: "Effective Date", type: "date", required: true },
      { key: "new_salary", label: "Revised Monthly Salary (PKR)", type: "text" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `In recognition of your dedication and performance at ${co}, we are pleased to promote you from ${val(c, "current_position")} to ${val(c, "new_position")} effective ${val(c, "effective_date")}.`,
      c.new_salary ? `Your revised monthly gross compensation will be PKR ${c.new_salary}.` : "",
      c.extra_notes || "Congratulations on this well-earned milestone!",
    ],
  },
  {
    key: "leave_approval_letter",
    name: "Leave Approval Letter",
    category: "hr_admin",
    description: "Official confirmation letter referencing an already-approved leave application.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [
      dateField,
      posField,
      { key: "leave_type", label: "Approved Leave Type", type: "text", required: true },
      { key: "leave_dates", label: "Approved Dates (From – To)", type: "text", required: true },
      { key: "approved_hours", label: "Approved Duration (Hours/Days)", type: "text", required: true },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `This letter confirms that your ${val(c, "leave_type")} request for ${val(c, "leave_dates")} (${val(c, "approved_hours")}) has been officially approved by ${co}.`,
      c.extra_notes || "Please ensure handover tasks are coordinated prior to your leave.",
    ],
  },

  // ─── CONFIDENTIALITY & SOFTWARE ENGINEERING ───
  {
    key: "nda_agreement",
    name: "Non-Disclosure Agreement (NDA)",
    category: "confidentiality",
    description: "Mutual or unilateral NDA protecting confidential business, client, and technical data.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["hr", "executive", "management"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      { key: "party_role", label: "Counterparty Role", type: "select", options: ["Employee", "Contractor", "Client / Partner"], required: true },
      { key: "purpose", label: "Purpose of Disclosure", type: "textarea", required: true },
      { key: "duration_years", label: "Confidentiality Term (Years)", type: "number", required: true },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `This Non-Disclosure Agreement is made on ${val(c, "date")} between ${co} and ${name} (${val(c, "party_role")}).`,
      `1. Purpose: ${val(c, "purpose")}.`,
      `2. Obligations: Recipient shall protect all proprietary source code, client data, credentials, and commercial information with strict confidentiality for ${val(c, "duration_years", "3")} year(s) following termination.`,
      `3. Security: No infrastructure secrets, API keys, or client personal data may be retained or copied outside authorized systems.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "ip_assignment_agreement",
    name: "Intellectual Property Assignment Agreement",
    category: "confidentiality",
    description: "Transfer and assignment of software, source code, and deliverables IP.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      { key: "deliverables", label: "Covered Software / Deliverables", type: "textarea", required: true },
      { key: "preexisting_ip", label: "Excluded Pre-Existing / Open-Source Libraries", type: "textarea" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `This Intellectual Property Assignment Agreement is executed on ${val(c, "date")} between ${co} and ${name}.`,
      `1. Assigned Deliverables: ${val(c, "deliverables")}.`,
      c.preexisting_ip ? `2. Pre-existing & Open-Source IP: ${c.preexisting_ip}.` : "",
      c.extra_notes || "",
    ],
  },

  // ─── DISCIPLINARY & SEPARATION ───
  {
    key: "warning_letter",
    name: "Formal Written Warning Letter",
    category: "disciplinary",
    description: "Human-reviewed disciplinary warning notice with corrective action plan.",
    referencePrefix: "LTR",
    isRestricted: true,
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      posField,
      deptField,
      { key: "warning_type", label: "Warning Level", type: "select", options: ["First Written Warning", "Final Written Warning", "Show Cause Notice"], required: true },
      { key: "incident_summary", label: "Verified Issue Description", type: "textarea", required: true },
      { key: "corrective_action", label: "Required Corrective Actions & Timeline", type: "textarea", required: true },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `This ${val(c, "warning_type")} is issued by ${co} regarding your role as ${val(c, "position")} (${val(c, "department", "Operations")}).`,
      `Summary of Issue: ${val(c, "incident_summary")}.`,
      `Required Corrective Action: ${val(c, "corrective_action")}.`,
      c.extra_notes || "Please acknowledge receipt of this notice.",
    ],
  },
  {
    key: "relieving_letter",
    name: "Relieving Letter",
    category: "disciplinary",
    description: "Confirm formal separation and clearance of handover obligations.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [
      dateField,
      posField,
      deptField,
      { key: "resignation_date", label: "Resignation / Notice Date", type: "date" },
      { key: "last_working_date", label: "Last Working Date", type: "date", required: true },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `With reference to your separation from ${co}${c.resignation_date ? ` (dated ${c.resignation_date})` : ""}, this is to confirm that you have been relieved from your duties as ${val(c, "position")} at the close of business on ${val(c, "last_working_date")}.`,
      c.extra_notes || "We thank you for your service and wish you all the best.",
    ],
  },
  {
    key: "termination_letter",
    name: "Termination Letter",
    category: "disciplinary",
    description: "Formal employment termination notice requiring Executive/CEO review.",
    referencePrefix: "LTR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [
      dateField,
      posField,
      { key: "termination_date", label: "Effective Last Working Date", type: "date", required: true },
      { key: "reason", label: "Reason Category", type: "select", options: ["End of Contract", "Redundancy", "Performance", "Policy Violation", "Mutual Agreement"], required: true },
      { key: "reason_details", label: "Neutral Factual Explanation", type: "textarea", required: true },
      { key: "settlement_details", label: "Final Settlement Terms", type: "textarea" },
      notesField,
    ],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `Please be advised that your employment with ${co} as ${val(c, "position")} will conclude effective ${val(c, "termination_date")} (${val(c, "reason")}).`,
      `Details: ${val(c, "reason_details")}.`,
      c.settlement_details ? `Final Settlement: ${c.settlement_details}.` : "",
      c.extra_notes || "",
    ],
  },

  // ─── GENERAL & CLIENT CORRESPONDENCE ───
  {
    key: "client_proposal_letter",
    name: "Client Proposal / Project Acceptance",
    category: "general",
    description: "Official commercial correspondence for external clients or partners.",
    referencePrefix: "LTR",
    allowedRoles: ["executive", "management", "finance"],
    verificationLevel: "public",
    fields: [
      dateField,
      { key: "organization_name", label: "Client / External Organization", type: "text" },
      { key: "project_title", label: "Project / Engagement Title", type: "text", required: true },
      { key: "body_text", label: "Letter Body", type: "textarea", required: true },
    ],
    renderBody: (c, name, co) => [
      `Dear ${name}${c.organization_name ? ` (${c.organization_name})` : ""},`,
      `Re: ${val(c, "project_title")}`,
      val(c, "body_text"),
      `Warm regards,\n${co}`,
    ],
  },
  {
    key: "interview_confirmation",
    name: "Interview Confirmation Letter",
    category: "recruitment",
    description: "Confirm scheduled interview date, time, and panel details.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive", "management"],
    verificationLevel: "public",
    fields: [dateField, posField, { key: "interview_date", label: "Confirmed Date & Time", type: "text", required: true }, { key: "interview_mode", label: "Location / Meeting Link", type: "text", required: true }, notesField],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `This letter confirms your upcoming interview for the ${val(c, "position")} position at ${co}, scheduled for ${val(c, "interview_date")} (${val(c, "interview_mode")}).`,
      c.extra_notes || "Please let us know if you require any scheduling adjustments.",
    ],
  },
  {
    key: "candidate_shortlisting",
    name: "Candidate Shortlisting Letter",
    category: "recruitment",
    description: "Inform a candidate that their application has been shortlisted.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [dateField, posField, deptField, notesField],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `We are pleased to inform you that your application for ${val(c, "position")} (${val(c, "department", "General")}) at ${co} has been shortlisted for the next stage of review.`,
      c.extra_notes || "Our recruitment team will contact you shortly with interview scheduling details.",
    ],
  },
  {
    key: "part_time_employment_agreement",
    name: "Part-Time Employment Agreement",
    category: "employment",
    description: "Binding part-time employment agreement specifying schedule and compensation.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [dateField, posField, deptField, { key: "joining_date", label: "Start Date", type: "date", required: true }, { key: "working_schedule", label: "Weekly Working Schedule", type: "text", required: true }, { key: "salary", label: "Compensation & Payment Frequency", type: "text", required: true }, { key: "notice_period", label: "Notice Period", type: "text", required: true }, notesField],
    renderBody: (c, name, co) => [
      `This Part-Time Employment Agreement is made on ${val(c, "date")} between ${co} and ${name}.`,
      `1. Role & Schedule: Engaged as ${val(c, "position")} in ${val(c, "department", "Operations")} starting ${val(c, "joining_date")} under schedule: ${val(c, "working_schedule")}.`,
      `2. Compensation & Notice: ${val(c, "salary")}. Termination notice period: ${val(c, "notice_period")}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "joining_confirmation",
    name: "Joining Confirmation Letter",
    category: "employment",
    description: "Confirm employee onboarding and official joining date.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [dateField, posField, deptField, { key: "joining_date", label: "Official Joining Date", type: "date", required: true }, notesField],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `Welcome to ${co}. This letter confirms your official joining as ${val(c, "position")} in the ${val(c, "department", "Operations")} department effective ${val(c, "joining_date")}.`,
      c.extra_notes || "We are excited to have you on the team.",
    ],
  },
  {
    key: "probation_extension",
    name: "Probation Extension Letter",
    category: "employment",
    description: "Notify employee of probationary period extension and review goals.",
    referencePrefix: "LTR",
    isRestricted: true,
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [dateField, posField, { key: "extended_until", label: "Extended Probation End Date", type: "date", required: true }, { key: "review_goals", label: "Key Focus Areas / Goals", type: "textarea", required: true }, notesField],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `Following your probation review at ${co} for the role of ${val(c, "position")}, your probationary period has been extended until ${val(c, "extended_until")}.`,
      `Focus Areas: ${val(c, "review_goals")}.`,
      c.extra_notes || "A follow-up review will be conducted prior to the end of the extended period.",
    ],
  },
  {
    key: "completion_letter",
    name: "Completion Letter (Legacy)",
    category: "internship",
    description: "Legacy completion letter classification preserved for historical records.",
    referencePrefix: "PLX-INT",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [dateField, posField, { key: "start_date", label: "Start Date", type: "date" }, { key: "end_date", label: "Completion Date", type: "date" }, notesField],
    renderBody: (c, name, co) => [
      `To Whom It May Concern,`,
      `This is to certify that ${name} successfully completed their ${val(c, "position")} engagement at ${co}${c.start_date ? ` (${c.start_date} to ${val(c, "end_date", "completion")})` : ""}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "internal_training_letter",
    name: "Internal Training Participation Letter",
    category: "internship",
    description: "Confirm employee participation in internal training or upskilling.",
    referencePrefix: "PLX-INT",
    allowedRoles: ["hr", "executive", "management"],
    verificationLevel: "public",
    fields: [dateField, { key: "program_name", label: "Training Program / Workshop", type: "text", required: true }, { key: "start_date", label: "Start Date", type: "date", required: true }, { key: "end_date", label: "End Date", type: "date" }, notesField],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `This confirms your nomination and participation in ${co}'s internal training program "${val(c, "program_name")}" commencing ${val(c, "start_date")}${c.end_date ? ` through ${c.end_date}` : ""}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "project_based_agreement",
    name: "Project-Based Engagement Agreement",
    category: "engagement",
    description: "Fixed-scope or milestone-based project engagement agreement.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["executive", "management"],
    verificationLevel: "restricted",
    fields: [dateField, { key: "project_title", label: "Project Name", type: "text", required: true }, { key: "project_scope", label: "Scope & Milestones", type: "textarea", required: true }, { key: "fee", label: "Fixed / Milestone Fee & Due Dates", type: "text", required: true }, notesField],
    renderBody: (c, name, co) => [
      `This Project-Based Engagement Agreement is executed on ${val(c, "date")} between ${co} and ${name} for "${val(c, "project_title")}".`,
      `1. Deliverables & Milestones: ${val(c, "project_scope")}.`,
      `2. Fee & Payment Schedule: ${val(c, "fee")}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "consultancy_retainer_agreement",
    name: "Consultancy / Retainer Agreement",
    category: "engagement",
    description: "Ongoing advisory or consultancy retainer agreement.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["executive", "management"],
    verificationLevel: "restricted",
    fields: [dateField, { key: "services", label: "Advisory Scope", type: "textarea", required: true }, { key: "retainer_fee", label: "Monthly Retainer Fee", type: "text", required: true }, { key: "notice_period", label: "Cancellation Notice", type: "text", required: true }, notesField],
    renderBody: (c, name, co) => [
      `This Consultancy Retainer Agreement is made on ${val(c, "date")} between ${co} and ${name}.`,
      `1. Advisory Scope: ${val(c, "services")}.`,
      `2. Retainer Fee: ${val(c, "retainer_fee")}. Termination Notice: ${val(c, "notice_period")}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "partnership_agreement",
    name: "Project-Specific Partnership Agreement",
    category: "commercial",
    description: "Formal project-specific business partnership agreement requiring CEO approval.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["executive"],
    verificationLevel: "restricted",
    fields: [dateField, { key: "project_name", label: "Partnership Venture / Project", type: "text", required: true }, { key: "contributions", label: "Parties' Contributions & Authority", type: "textarea", required: true }, { key: "financial_terms", label: "Financial & Governance Terms", type: "textarea", required: true }, { key: "exit_terms", label: "Dispute Resolution & Exit Terms", type: "textarea", required: true }, notesField],
    renderBody: (c, name, co) => [
      `This Project-Specific Partnership Agreement is entered into on ${val(c, "date")} between ${co} and ${name} regarding "${val(c, "project_name")}".`,
      `1. Contributions & Authority: ${val(c, "contributions")}.`,
      `2. Financial & Governance Terms: ${val(c, "financial_terms")}.`,
      `3. Dispute Resolution & Exit: ${val(c, "exit_terms")}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "internship_experience_letter",
    name: "Internship Experience Letter",
    category: "experience",
    description: "Verified internship experience letter with dates and supervisor remarks.",
    referencePrefix: "PLX-EXP",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [dateField, posField, deptField, { key: "joining_date", label: "Start Date", type: "date", required: true }, { key: "leaving_date", label: "End Date", type: "date", required: true }, { key: "responsibilities", label: "Skills & Contributions", type: "textarea" }, notesField],
    renderBody: (c, name, co) => {
      const dur = calculateServiceDuration(c.joining_date, c.leaving_date);
      return [
        `To Whom It May Concern,`,
        `This is to certify that ${name} completed an internship at ${co} as ${val(c, "position")} (${val(c, "department", "Engineering")}) from ${val(c, "joining_date")} to ${val(c, "leaving_date")}${dur ? ` (${dur})` : ""}.`,
        c.responsibilities ? `Key Areas & Technologies: ${c.responsibilities}.` : "",
        c.extra_notes || "We wish them every success in their future career.",
      ];
    },
  },
  {
    key: "contractor_experience_letter",
    name: "Contractor / Service Experience Letter",
    category: "experience",
    description: "Verified service confirmation for independent contractors.",
    referencePrefix: "PLX-EXP",
    allowedRoles: ["hr", "executive", "management"],
    verificationLevel: "public",
    fields: [dateField, { key: "service_role", label: "Engaged Service / Role", type: "text", required: true }, { key: "start_date", label: "Engagement Start Date", type: "date", required: true }, { key: "end_date", label: "Engagement End Date", type: "date" }, { key: "deliverables", label: "Verified Deliverables", type: "textarea" }, notesField],
    renderBody: (c, name, co) => [
      `To Whom It May Concern,`,
      `This confirms that ${name} provided independent ${val(c, "service_role")} services to ${co} from ${val(c, "start_date")} to ${val(c, "end_date", "present")}.`,
      c.deliverables ? `Deliverables: ${c.deliverables}.` : "",
      c.extra_notes || "",
    ],
  },
  {
    key: "project_contribution_letter",
    name: "Project Contribution & Reference Letter",
    category: "experience",
    description: "Verify an individual's contribution to specific company projects.",
    referencePrefix: "PLX-EXP",
    allowedRoles: ["hr", "executive", "management"],
    verificationLevel: "public",
    fields: [dateField, posField, { key: "project_name", label: "Project Name", type: "text", required: true }, { key: "contributions", label: "Verified Contributions", type: "textarea", required: true }, notesField],
    renderBody: (c, name, co) => [
      `To Whom It May Concern,`,
      `This letter verifies ${name}'s contributions as ${val(c, "position")} on the "${val(c, "project_name")}" initiative at ${co}.`,
      `Verified Contributions: ${val(c, "contributions")}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "department_transfer_letter",
    name: "Designation / Department Transfer Letter",
    category: "hr_admin",
    description: "Official notice of internal department or designation change.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive"],
    verificationLevel: "public",
    fields: [dateField, { key: "new_position", label: "New Designation", type: "text", required: true }, { key: "new_department", label: "New Department", type: "text", required: true }, { key: "effective_date", label: "Effective Date", type: "date", required: true }, notesField],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `Effective ${val(c, "effective_date")}, your role at ${co} is updated to ${val(c, "new_position")} in the ${val(c, "new_department")} department.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "wfh_approval_letter",
    name: "Work From Home / Official Duty Letter",
    category: "hr_admin",
    description: "Formal authorization for remote work or official duty assignment.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive", "management"],
    verificationLevel: "public",
    fields: [dateField, posField, { key: "arrangement", label: "Work Arrangement / Location", type: "text", required: true }, { key: "effective_dates", label: "Authorized Dates", type: "text", required: true }, notesField],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `${co} hereby authorizes your ${val(c, "arrangement")} arrangement as ${val(c, "position")} for the period ${val(c, "effective_dates")}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "appreciation_letter",
    name: "Appreciation & Recognition Letter",
    category: "hr_admin",
    description: "Formal recognition of outstanding employee performance or milestone.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive", "management"],
    verificationLevel: "public",
    fields: [dateField, posField, { key: "achievement", label: "Verified Achievement / Milestone", type: "textarea", required: true }, notesField],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `On behalf of ${co}, we extend our sincere appreciation for your exceptional contribution as ${val(c, "position")}.`,
      `Recognition Details: ${val(c, "achievement")}.`,
      c.extra_notes || "Thank you for your continued dedication and excellence.",
    ],
  },
  {
    key: "software_development_agreement",
    name: "Software Development & SLA Agreement",
    category: "confidentiality",
    description: "Client software engineering, source code handover, and maintenance SLA.",
    referencePrefix: "PLX-AGR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["executive", "management"],
    verificationLevel: "restricted",
    fields: [dateField, { key: "project_scope", label: "Software Scope & Deliverables", type: "textarea", required: true }, { key: "sla_terms", label: "Support & SLA Terms", type: "textarea", required: true }, { key: "ip_terms", label: "Source Code & Licensing Terms", type: "textarea", required: true }, notesField],
    renderBody: (c, name, co) => [
      `This Software Development & SLA Agreement is executed on ${val(c, "date")} between ${co} and ${name}.`,
      `1. Scope & Deliverables: ${val(c, "project_scope")}.`,
      `2. Source Code & IP: ${val(c, "ip_terms")}.`,
      `3. Maintenance & SLA: ${val(c, "sla_terms")}.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "show_cause_notice",
    name: "Show Cause / Disciplinary Notice",
    category: "disciplinary",
    description: "Formal notice requesting written explanation prior to disciplinary review.",
    referencePrefix: "LTR",
    isRestricted: true,
    allowedRoles: ["hr", "executive"],
    verificationLevel: "restricted",
    fields: [dateField, posField, { key: "incident_summary", label: "Factual Summary & Dates", type: "textarea", required: true }, { key: "response_deadline", label: "Written Response Deadline", type: "date", required: true }, notesField],
    renderBody: (c, name, co) => [
      `Dear ${name},`,
      `This Show Cause Notice is issued by ${co} regarding your role as ${val(c, "position")}.`,
      `Matter Requiring Explanation: ${val(c, "incident_summary")}.`,
      `Please submit your written response by ${val(c, "response_deadline")} for human HR review.`,
      c.extra_notes || "",
    ],
  },
  {
    key: "authorization_letter",
    name: "Corporate Authorization Letter",
    category: "general",
    description: "Authorize an individual or representative to act on behalf of the company.",
    referencePrefix: "LTR",
    isRestricted: true,
    requiresCeoApproval: true,
    allowedRoles: ["executive"],
    verificationLevel: "public",
    fields: [dateField, { key: "authorized_scope", label: "Authorized Scope / Purpose", type: "textarea", required: true }, { key: "valid_until", label: "Valid Until", type: "date" }, notesField],
    renderBody: (c, name, co) => [
      `To Whom It May Concern,`,
      `${co} hereby authorizes ${name} to represent the company for the following specific purpose: ${val(c, "authorized_scope")}.`,
      c.valid_until ? `This authorization remains valid until ${c.valid_until} unless revoked earlier.` : "",
      c.extra_notes || "",
    ],
  },
  {
    key: "custom",
    name: "Custom Corporate Letter",
    category: "general",
    description: "Flexible custom corporate letter on official Prolx Limited letterhead.",
    referencePrefix: "LTR",
    allowedRoles: ["hr", "executive", "management", "finance"],
    verificationLevel: "public",
    fields: [
      dateField,
      { key: "custom_subject", label: "Subject Line", type: "text", required: true },
      { key: "body_text", label: "Letter Body", type: "textarea", required: true },
    ],
    renderBody: (c, name) => [`Dear ${name},`, val(c, "body_text")],
  },
];

export function getTemplateByKey(key: string): LetterTemplateDef | undefined {
  return LETTER_TEMPLATES.find((t) => t.key === key);
}

export function getLayoutVariant(templateKey: string, category?: string): DocumentLayoutVariant {
  const tpl = getTemplateByKey(templateKey);
  if (tpl?.layoutVariant) return tpl.layoutVariant;
  const cat = tpl?.category || category || "general";
  if (cat === "recruitment") return "recruitment";
  if (cat === "experience") return "experience";
  if (cat === "employment" || cat === "engagement" || cat === "commercial" || cat === "confidentiality") return "agreement";
  if (cat === "disciplinary") return "hr_notice";
  if (templateKey === "salary_certificate") return "financial";
  if (cat === "hr_admin") return "hr_notice";
  return "correspondence";
}

export function sanitizePdfFilename(subject: string, letterId: string, ext: "pdf" | "docx" = "pdf"): string {
  const cleanSubj = subject
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40) || "Document";
  const cleanId = letterId.replace(/[^a-zA-Z0-9-]+/g, "");
  return `PROLX_${cleanSubj}_${cleanId}.${ext}`;
}

