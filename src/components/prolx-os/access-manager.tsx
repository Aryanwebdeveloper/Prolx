"use client";

import { useActionState, useEffect, useState } from "react";
import { Building2, CheckCircle2, Search, Shield, ShieldCheck, Trash2 } from "lucide-react";
import { mutateWorkspace, type MutationState } from "@/app/dashboard/workspaces/actions";
import { EmployeeAvatar, EmptyState, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { workspaceTitles, type Workspace, type WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export type AccessAccount = {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string;
  status: string;
  department_id: string | null;
  designation: string | null;
  avatar_url?: string | null;
  employee_code?: string | null;
};

export type RoleAssignmentRow = {
  id: string;
  profile_id: string;
  workspace: string;
  department_id: string | null;
  expires_at: string | null;
  revoked_at: string | null;
};

const ASSIGNABLE_ROLES: { key: Workspace; label: string; description: string }[] = [
  { key: "staff", label: "Employee / Staff", description: "Personal attendance, tasks, leave, timesheets & payslips." },
  { key: "hr", label: "Human Resources", description: "Employee directory, attendance, corrections, leave & recruitment." },
  { key: "management", label: "Corporate Management", description: "Cross-department projects, milestones, tasks & performance." },
  { key: "team", label: "Department Head / Team Lead", description: "Department-scoped team tasks, projects & reviews." },
  { key: "sales", label: "Sales & CRM", description: "Leads, client companies, deals & sales pipeline." },
  { key: "finance", label: "Finance & Accounts", description: "Invoices, payments, expenses & payroll." },
];

const initialState: MutationState = {};

export function AccessManager({
  grant,
  currentUserId,
  accounts,
  assignments,
  departments,
}: {
  grant: WorkspaceGrant;
  currentUserId: string;
  accounts: AccessAccount[];
  assignments: RoleAssignmentRow[];
  departments: { id: string; name: string }[];
}) {
  const [search, setSearch] = useState("");
  const [selectedAccount, setSelectedAccount] = useState<AccessAccount | null>(null);
  const [selectedRole, setSelectedRole] = useState<Workspace>("hr");
  const [selectedDept, setSelectedDept] = useState<string>(departments[0]?.id ?? "");
  const [durationType, setDurationType] = useState<"permanent" | "temporary">("permanent");
  const [expiryDate, setExpiryDate] = useState("");

  const [grantState, grantAction, grantPending] = useActionState(mutateWorkspace, initialState);
  const [revokeState, revokeAction, revokePending] = useActionState(mutateWorkspace, initialState);

  const deptNames = Object.fromEntries(departments.map((d) => [d.id, d.name]));

  const filteredAccounts = accounts.filter((acc) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (acc.full_name ?? "").toLowerCase().includes(q) ||
      (acc.email ?? "").toLowerCase().includes(q) ||
      (acc.designation ?? "").toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    if (grantState.success) {
      const t = setTimeout(() => setSelectedAccount(null), 1000);
      return () => clearTimeout(t);
    }
  }, [grantState.success]);

  function activeRolesFor(profileId: string) {
    return assignments.filter(
      (a) =>
        a.profile_id === profileId &&
        !a.revoked_at &&
        (!a.expires_at || Date.parse(a.expires_at) > Date.now())
    );
  }

  return (
    <div className="space-y-5">
      {/* Search & summary header */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employees by name, email, or role..."
            className="h-10 pl-9"
            aria-label="Search employees for access management"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Showing {filteredAccounts.length} of {accounts.length} accounts · Multi-role access preserves single employee identity
        </p>
      </div>

      {revokeState.error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {revokeState.error}
        </p>
      )}
      {revokeState.success && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          Workspace role revoked.
        </p>
      )}

      {/* Employee Access Table */}
      {filteredAccounts.length === 0 ? (
        <EmptyState
          icon={Shield}
          title="No matching employees"
          description="Try a different name, email, or designation filter."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Employee</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Department</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Assigned Workspaces</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Manage</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filteredAccounts.map((acc) => {
                const name = acc.full_name || acc.email || "Employee";
                const activeRoles = activeRolesFor(acc.id);
                const canEdit = acc.status === "active" && acc.role !== "client" && acc.id !== currentUserId;
                return (
                  <tr key={acc.id} className="transition-colors hover:bg-muted/25">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <EmployeeAvatar name={name} src={acc.avatar_url} size="md" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{name}</p>
                          <p className="truncate text-xs text-muted-foreground">{acc.designation || acc.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {acc.department_id ? deptNames[acc.department_id] ?? "Assigned" : "Unassigned"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <StatusBadge
                          status="active"
                          label={acc.role === "admin" ? "Super Admin" : workspaceTitles[acc.role as Workspace] ?? acc.role}
                        />
                        {activeRoles.map((r) => (
                          <span
                            key={r.id}
                            className="inline-flex items-center gap-1 rounded-full border border-[#008C83]/30 bg-[#008C83]/10 px-2.5 py-0.5 text-xs font-medium text-[#008C83] dark:text-[#5EEAD4]"
                          >
                            {workspaceTitles[r.workspace as Workspace] ?? r.workspace}
                            {r.department_id ? ` · ${deptNames[r.department_id] ?? "Dept"}` : ""}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={acc.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canEdit ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedAccount(acc)}
                        >
                          <ShieldCheck size={14} className="mr-1.5 text-[#008C83]" aria-hidden="true" />
                          Manage Access
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {acc.id === currentUserId ? "Current user" : "Protected"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Manage Access Drawer */}
      <Sheet open={Boolean(selectedAccount)} onOpenChange={(open) => !open && setSelectedAccount(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {selectedAccount && (
            <>
              <SheetHeader>
                <SheetTitle>Manage Workspace Access</SheetTitle>
                <SheetDescription>
                  Assign additional workspaces or revoke existing grants without creating duplicate employee accounts.
                </SheetDescription>
              </SheetHeader>

              <div className="mt-6 space-y-6">
                {/* Section 1: Employee info */}
                <div className="flex items-center gap-3 rounded-xl border bg-muted/30 p-3.5">
                  <EmployeeAvatar name={selectedAccount.full_name || selectedAccount.email || "Employee"} size="lg" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-foreground">{selectedAccount.full_name || "Employee"}</p>
                    <p className="truncate text-xs text-muted-foreground">{selectedAccount.email}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Base role: <strong>{selectedAccount.role}</strong>
                      {selectedAccount.department_id ? ` · ${deptNames[selectedAccount.department_id] ?? ""}` : ""}
                    </p>
                  </div>
                </div>

                {/* Current Active Grants */}
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Current Additional Grants
                  </h3>
                  {activeRolesFor(selectedAccount.id).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No additional workspace grants assigned yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {activeRolesFor(selectedAccount.id).map((r) => (
                        <div key={r.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                          <div>
                            <p className="font-medium">{workspaceTitles[r.workspace as Workspace] ?? r.workspace}</p>
                            <p className="text-xs text-muted-foreground">
                              Scope: {r.department_id ? deptNames[r.department_id] ?? "Department" : "Organization"}
                              {r.expires_at ? ` · Expires ${r.expires_at.slice(0, 10)}` : " · Permanent"}
                            </p>
                          </div>
                          <form action={revokeAction}>
                            <input type="hidden" name="org" value={grant.organization_id} />
                            <input type="hidden" name="workspace" value={grant.workspace} />
                            <input type="hidden" name="intent" value="revoke" />
                            <input type="hidden" name="id" value={r.id} />
                            <Button type="submit" variant="ghost" size="sm" disabled={revokePending} className="text-red-600 hover:bg-red-50 hover:text-red-700">
                              <Trash2 size={14} className="mr-1" aria-hidden="true" />
                              Revoke
                            </Button>
                          </form>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Section 2-5: Grant New Workspace */}
                <form action={grantAction} className="space-y-4 border-t pt-5">
                  <input type="hidden" name="org" value={grant.organization_id} />
                  <input type="hidden" name="workspace" value={grant.workspace} />
                  <input type="hidden" name="intent" value="grant" />
                  <input type="hidden" name="profile" value={selectedAccount.id} />
                  <input type="hidden" name="role" value={selectedRole} />
                  <input type="hidden" name="destination" value={selectedRole === "team" ? selectedDept : ""} />
                  <input type="hidden" name="expiry" value={durationType === "temporary" ? expiryDate : ""} />

                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Grant Additional Workspace
                    </h3>
                    <div className="grid gap-2">
                      {ASSIGNABLE_ROLES.map((role) => {
                        const active = selectedRole === role.key;
                        return (
                          <button
                            key={role.key}
                            type="button"
                            onClick={() => setSelectedRole(role.key)}
                            className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                              active
                                ? "border-[#008C83] bg-[#008C83]/5 dark:bg-[#008C83]/15"
                                : "hover:bg-muted/40"
                            }`}
                          >
                            <div className={`mt-0.5 h-4 w-4 shrink-0 rounded-full border ${active ? "border-4 border-[#008C83]" : "border-muted-foreground/40"}`} />
                            <div>
                              <p className="text-sm font-medium text-foreground">{role.label}</p>
                              <p className="text-xs text-muted-foreground">{role.description}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Scope configuration for Department Head */}
                  {selectedRole === "team" && (
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <label className="grid gap-1.5 text-sm font-medium">
                        <span className="flex items-center gap-1.5">
                          <Building2 size={14} className="text-[#008C83]" aria-hidden="true" />
                          Department scope <span className="text-red-500">*</span>
                        </span>
                        <select
                          value={selectedDept}
                          onChange={(e) => setSelectedDept(e.target.value)}
                          required
                          className="h-10 rounded-md border bg-background px-3 text-sm"
                        >
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}

                  {/* Access Duration */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Access Duration</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setDurationType("permanent")}
                        className={`rounded-lg border px-3 py-2 text-xs font-medium ${durationType === "permanent" ? "border-[#008C83] bg-[#008C83]/10 text-[#008C83]" : ""}`}
                      >
                        Permanent assignment
                      </button>
                      <button
                        type="button"
                        onClick={() => setDurationType("temporary")}
                        className={`rounded-lg border px-3 py-2 text-xs font-medium ${durationType === "temporary" ? "border-[#008C83] bg-[#008C83]/10 text-[#008C83]" : ""}`}
                      >
                        Temporary (with expiry)
                      </button>
                    </div>
                    {durationType === "temporary" && (
                      <Input
                        type="date"
                        required
                        value={expiryDate}
                        onChange={(e) => setExpiryDate(e.target.value)}
                      />
                    )}
                  </div>

                  {/* Effective Permission Preview */}
                  <div className="rounded-xl border bg-muted/30 p-3 text-xs text-muted-foreground">
                    <p className="font-semibold text-foreground">Effective Permission Preview</p>
                    <p className="mt-1">
                      <strong>{selectedAccount.full_name || selectedAccount.email}</strong> will gain{" "}
                      <strong>{workspaceTitles[selectedRole]}</strong> access scoped to{" "}
                      <strong>{selectedRole === "team" ? deptNames[selectedDept] || "selected department" : grant.organization_name}</strong>{" "}
                      ({durationType === "permanent" ? "no expiry" : `expires ${expiryDate || "on selected date"}`}).
                    </p>
                  </div>

                  {grantState.error && (
                    <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                      {grantState.error}
                    </p>
                  )}
                  {grantState.success && (
                    <p role="status" className="flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                      <CheckCircle2 size={14} aria-hidden="true" />
                      Workspace access granted.
                    </p>
                  )}

                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setSelectedAccount(null)}>
                      Close
                    </Button>
                    <Button type="submit" disabled={grantPending || (selectedRole === "team" && !selectedDept)} className="bg-[#008C83] text-white hover:bg-[#00756E]">
                      {grantPending ? "Saving..." : "Grant Access"}
                    </Button>
                  </div>
                </form>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

