"use client";

import { useState } from "react";
import { Building2, LayoutGrid, List, Pencil, Search, UserPlus } from "lucide-react";
import type { AccessAccount } from "@/components/prolx-os/access-manager";
import { Choice, Field, labelStatus } from "@/components/prolx-os/records";
import { EmployeeAvatar, EmptyState, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { WorkspaceForm } from "@/components/prolx-os/workspace-controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export function EmployeeDirectory({
  grant,
  accounts,
  departments,
  canCreateDepartment,
}: {
  grant: WorkspaceGrant;
  accounts: AccessAccount[];
  departments: { id: string; name: string }[];
  canCreateDepartment: boolean;
}) {
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [editing, setEditing] = useState<AccessAccount | null>(null);
  const [createDeptOpen, setCreateDeptOpen] = useState(false);

  const deptMap = Object.fromEntries(departments.map((d) => [d.id, d.name]));
  const deptOptions = departments.map((d) => ({ value: d.id, label: d.name }));

  const filtered = accounts.filter((acc) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const hit =
        (acc.full_name ?? "").toLowerCase().includes(q) ||
        (acc.email ?? "").toLowerCase().includes(q) ||
        (acc.designation ?? "").toLowerCase().includes(q) ||
        (acc.employee_code ?? "").toLowerCase().includes(q);
      if (!hit) return false;
    }
    if (deptFilter !== "all") {
      if (deptFilter === "unassigned" && acc.department_id) return false;
      if (deptFilter !== "unassigned" && acc.department_id !== deptFilter) return false;
    }
    if (statusFilter !== "all" && acc.status !== statusFilter) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, ID, designation..."
              className="h-9 pl-8"
              aria-label="Search employees"
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
          >
            <option value="all">All departments</option>
            <option value="unassigned">Unassigned</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border bg-muted/40 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-label="List view"
              className={`rounded-md p-1.5 ${viewMode === "list" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              <List size={15} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-label="Card view"
              className={`rounded-md p-1.5 ${viewMode === "grid" ? "bg-background shadow-sm" : "text-muted-foreground"}`}
            >
              <LayoutGrid size={15} />
            </button>
          </div>
          {canCreateDepartment && (
            <Button type="button" size="sm" variant="outline" onClick={() => setCreateDeptOpen(true)}>
              <Building2 size={14} className="mr-1.5" aria-hidden="true" />
              Add department
            </Button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching personnel"
          description="Try clearing your search or department filter."
        />
      ) : viewMode === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((acc) => {
            const name = acc.full_name || acc.email || "Employee";
            const canEdit = acc.status === "active" && acc.role !== "client";
            return (
              <div key={acc.id} className="flex flex-col justify-between rounded-xl border bg-card p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <EmployeeAvatar name={name} src={acc.avatar_url} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-semibold text-foreground">{name}</p>
                      <StatusBadge status={acc.status} />
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{acc.designation || labelStatus(acc.role)}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">{acc.email}</p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs">
                  <span className="truncate text-muted-foreground">
                    {acc.department_id ? deptMap[acc.department_id] ?? "Assigned" : "No department"}
                  </span>
                  {canEdit && (
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing(acc)}>
                      <Pencil size={12} className="mr-1" />
                      Edit
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Employee</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">ID</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Department</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Role &amp; Status</th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.map((acc) => {
                const name = acc.full_name || acc.email || "Employee";
                const canEdit = acc.status === "active" && acc.role !== "client";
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
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {acc.employee_code || "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-foreground">
                      {acc.department_id ? deptMap[acc.department_id] ?? "Assigned" : <span className="text-amber-600">Unassigned</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={acc.status} />
                        <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">{labelStatus(acc.role)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canEdit ? (
                        <Button type="button" size="sm" variant="outline" onClick={() => setEditing(acc)}>
                          <Pencil size={12} className="mr-1.5" aria-hidden="true" />
                          Assign / Edit
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Sheet open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{editing?.full_name || editing?.email || "Employee"}</SheetTitle>
            <SheetDescription>Assign department and designation for this employee.</SheetDescription>
          </SheetHeader>
          {editing && (
            <div className="mt-6">
              <WorkspaceForm
                key={`${editing.id}:${editing.department_id}:${editing.designation}`}
                grant={grant}
                intent="employee"
                label="Save assignment"
                fields={{ profile: editing.id }}
              >
                <Choice label="Department" name="destination" options={deptOptions} optional="Unassigned" value={editing.department_id ?? undefined} />
                <Field label="Designation" name="designation" value={editing.designation ?? undefined} placeholder="e.g. Senior Software Engineer" />
              </WorkspaceForm>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={createDeptOpen} onOpenChange={setCreateDeptOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Create Department</SheetTitle>
            <SheetDescription>Add a new organizational department for team and project assignment.</SheetDescription>
          </SheetHeader>
          <div className="mt-6">
            <WorkspaceForm grant={grant} intent="department" label="Create department">
              <Field label="Department name" name="name" required placeholder="e.g. Software Development" />
            </WorkspaceForm>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

