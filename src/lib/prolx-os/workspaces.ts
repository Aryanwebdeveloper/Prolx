export const workspaceTitles = {
  executive: "CEO / Super Admin",
  hr: "Human Resources",
  management: "Corporate Management",
  team: "Department Head / Team Lead",
  staff: "Employee / Staff",
  client: "Client Portal",
  sales: "Sales & CRM",
  finance: "Finance & Accounts",
} as const;

export const legacyRoleLabels: Record<string, string> = {
  admin: "CEO / Super Admin",
  hr_manager: "Human Resources",
  project_manager: "Corporate Management",
  team_lead: "Department Head",
  staff: "Employee / Staff",
  client: "Client",
  executive: "CEO / Super Admin",
  hr: "Human Resources",
  management: "Corporate Management",
  team: "Department Head / Team Lead",
  sales: "Sales & CRM",
  finance: "Finance & Accounts",
};

export function formatRoleLabel(role: string | null | undefined): string {
  if (!role) return "Employee / Staff";
  const key = role.trim().toLowerCase();
  return legacyRoleLabels[key] ?? role.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export const accountStatusLabels: Record<string, string> = {
  invited: "Invited",
  pending: "Pending Approval",
  active: "Active",
  rejected: "Rejected",
  suspended: "Suspended",
  archived: "Archived",
};

export const primaryDepartmentNames = [
  "Software Development",
  "Design & Creative",
  "Digital Marketing & Sales",
  "HR & Corporate Operations",
] as const;

export const publicPublicationStatuses = [
  "draft",
  "pending_review",
  "published",
  "hidden",
  "archived",
] as const;
export type PublicPublicationStatus = (typeof publicPublicationStatuses)[number];

export type Workspace = keyof typeof workspaceTitles;

export type WorkspaceGrant = {
  organization_id: string;
  organization_name: string;
  workspace: Workspace;
  department_id: string | null;
};

export function isWorkspace(value: string): value is Workspace {
  return Object.hasOwn(workspaceTitles, value);
}

export function workspacePath(grant: WorkspaceGrant, section?: string) {
  const params = new URLSearchParams({ org: grant.organization_id });
  if (grant.department_id) params.set("department", grant.department_id);
  if (section) params.set("section", section);
  return `/dashboard/workspaces/${grant.workspace}?${params.toString()}`;
}

export const projectStatuses = ["planned", "active", "on_hold", "complete", "archived"] as const;
export const leadStages = ["new", "qualified", "proposal", "won", "lost"] as const;
export const invoiceStatuses = ["draft", "sent", "paid", "overdue", "cancelled"] as const;
export type InvoiceStatus = typeof invoiceStatuses[number];
export const invoiceTransitions: Record<InvoiceStatus, InvoiceStatus[]> = {
  draft: ["sent", "cancelled"], sent: ["paid", "overdue", "cancelled"],
  overdue: ["paid", "cancelled"], paid: [], cancelled: [],
};
export const taskTransitions: Record<string, string[]> = {
  todo: ["in_progress"],
  in_progress: ["todo", "review"],
  review: ["in_progress", "done"],
  done: ["in_progress"],
};
