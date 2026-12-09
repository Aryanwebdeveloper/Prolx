"use client";

import { useState } from "react";
import {
  Archive,
  Building2,
  Code2,
  FolderKanban,
  GitBranch,
  LayoutGrid,
  Loader2,
  Megaphone,
  Palette,
  Plus,
  Settings2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { manageDepartmentOrTeamAction } from "@/app/dashboard/workspaces/people-actions";
import type {
  AssignableEmployeeOption,
  AuthoritativeDepartmentSummary,
  DepartmentTeamSummary,
} from "@/app/dashboard/workspaces/org-actions";
import { TeamAssignmentDrawer } from "@/components/prolx-os/team-assignment-drawer";
import { EmployeeAvatar, EmptyState } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";
import { cn } from "@/lib/utils";

export type DepartmentSummary = AuthoritativeDepartmentSummary;

const ICON_MAP: Record<string, typeof Building2> = {
  Code2,
  Palette,
  Megaphone,
  Users,
  Building2,
};

export function DepartmentsDirectory({
  grant,
  departments,
  employees,
  assignableEmployees = [],
  canManage,
  onMutated,
}: {
  grant: WorkspaceGrant;
  departments: DepartmentSummary[];
  employees: { id: string; full_name: string }[];
  assignableEmployees?: AssignableEmployeeOption[];
  canManage: boolean;
  onMutated?: () => void;
}) {
  const [view, setView] = useState<"cards" | "orgchart">("cards");
  const [selectedDept, setSelectedDept] = useState<DepartmentSummary | null>(null);
  const [managingTeam, setManagingTeam] = useState<{ team: DepartmentTeamSummary; departmentName: string } | null>(null);
  const [createDeptOpen, setCreateDeptOpen] = useState(false);
  const [editDept, setEditDept] = useState<DepartmentSummary | null>(null);
  const [createTeamDept, setCreateTeamDept] = useState<DepartmentSummary | null>(null);
  const [saving, setSaving] = useState(false);

  // Form states
  const [deptName, setDeptName] = useState("");
  const [deptDesc, setDeptDesc] = useState("");
  const [deptHeadId, setDeptHeadId] = useState("");
  const [deptCorpId, setDeptCorpId] = useState("");
  const [deptColor, setDeptColor] = useState("#008C83");

  const [teamName, setTeamName] = useState("");
  const [teamLeadId, setTeamLeadId] = useState("");

  function openEdit(d: DepartmentSummary) {
    setEditDept(d);
    setDeptName(d.name);
    setDeptDesc(d.description || "");
    setDeptHeadId(d.head_id || "");
    setDeptCorpId(d.corporate_manager_id || "");
    setDeptColor(d.accent_color || "#008C83");
  }

  async function handleSaveDept(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await manageDepartmentOrTeamAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      intent: editDept ? "update_dept" : "create_dept",
      id: editDept?.id,
      name: deptName,
      description: deptDesc,
      headId: deptHeadId || null,
      corporateManagerId: deptCorpId || null,
      accentColor: deptColor,
    });
    setSaving(false);
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Saved.");
      setCreateDeptOpen(false);
      setEditDept(null);
      onMutated?.();
      window.location.reload();
    }
  }

  async function handleCreateTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!createTeamDept) return;
    setSaving(true);
    const res = await manageDepartmentOrTeamAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      intent: "create_team",
      departmentId: createTeamDept.id,
      name: teamName,
      leadId: teamLeadId || null,
    });
    setSaving(false);
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Team created.");
      setCreateTeamDept(null);
      setTeamName("");
      setTeamLeadId("");
      window.location.reload();
    }
  }

  async function handleArchiveDept(id: string) {
    setSaving(true);
    const res = await manageDepartmentOrTeamAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      intent: "archive_dept",
      id,
    });
    setSaving(false);
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Department archived.");
      setSelectedDept(null);
      window.location.reload();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border bg-card p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setView("cards")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold",
              view === "cards" ? "bg-[#008C83] text-white" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <LayoutGrid size={13} />
            Department Directory
          </button>
          <button
            type="button"
            onClick={() => setView("orgchart")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold",
              view === "orgchart" ? "bg-[#008C83] text-white" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <GitBranch size={13} />
            Organization Chart
          </button>
        </div>

        {canManage && (
          <Button
            size="sm"
            onClick={() => {
              setDeptName("");
              setDeptDesc("");
              setDeptHeadId("");
              setDeptCorpId("");
              setDeptColor("#008C83");
              setCreateDeptOpen(true);
            }}
            className="bg-[#008C83] text-white hover:bg-[#00736B]"
          >
            <Plus size={14} className="mr-1.5" />
            Add Department
          </Button>
        )}
      </div>

      {departments.length === 0 ? (
        <EmptyState icon={Building2} title="No departments configured" description="Create your primary company departments to organize teams." />
      ) : view === "cards" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {departments.map((d) => {
            const Icon = ICON_MAP[d.icon || "Building2"] || Building2;
            const totalTasks = d.pending_tasks + d.completed_tasks;
            const progress = totalTasks > 0 ? Math.round((d.completed_tasks / totalTasks) * 100) : 0;
            const accent = d.accent_color || "#008C83";
            return (
              <div key={d.id} className="flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: accent }}
                      >
                        <Icon size={20} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold text-foreground">{d.name}</h3>
                          {d.is_primary && (
                            <span className="rounded-full bg-[#008C83]/10 px-2 py-0.5 text-[10px] font-semibold text-[#008C83]">
                              Primary
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground line-clamp-1">{d.description || "Department unit"}</p>
                      </div>
                    </div>
                    {canManage && (
                      <Button size="icon" variant="ghost" onClick={() => openEdit(d)} aria-label={`Edit ${d.name}`}>
                        <Settings2 size={15} />
                      </Button>
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-muted/30 p-3 text-xs">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Department Head</p>
                      <p className="font-medium text-foreground">{d.head_name || "Unassigned"}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Corporate Manager</p>
                      <p className="font-medium text-foreground">{d.corporate_manager_name || "Unassigned"}</p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg border p-2">
                      <p className="text-base font-bold text-foreground">{d.employee_count}</p>
                      <p className="text-[11px] text-muted-foreground">Employees</p>
                    </div>
                    <div className="rounded-lg border p-2">
                      <p className="text-base font-bold text-foreground">{d.active_projects}</p>
                      <p className="text-[11px] text-muted-foreground">Active Projects</p>
                    </div>
                    <div className="rounded-lg border p-2">
                      <p className="text-base font-bold text-foreground">{d.pending_tasks}</p>
                      <p className="text-[11px] text-muted-foreground">Pending Tasks</p>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>Task Completion Progress</span>
                      <span>{progress}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full transition-all" style={{ width: `${progress}%`, backgroundColor: accent }} />
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t pt-3">
                  <div className="flex -space-x-2">
                    {d.members.slice(0, 5).map((m) => (
                      <div key={m.id} className="rounded-full ring-2 ring-background">
                        <EmployeeAvatar name={m.full_name} src={m.avatar_url} size="sm" />
                      </div>
                    ))}
                    {d.members.length > 5 && (
                      <span className="flex h-8 w-8 items-center justify-center rounded-full border bg-muted text-[11px] font-semibold">
                        +{d.members.length - 5}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {canManage && (
                      <Button size="sm" variant="ghost" onClick={() => setCreateTeamDept(d)}>
                        + Team
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => setSelectedDept(d)}>
                      Open Department
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Visual Organization Chart */
        <div className="rounded-2xl border bg-card p-6 shadow-sm overflow-x-auto">
          <div className="min-w-[680px] space-y-6">
            <div className="mx-auto max-w-xs rounded-xl border-2 border-[#008C83] bg-[#008C83]/5 p-3 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#008C83]">Executive Leadership</p>
              <p className="mt-0.5 text-sm font-bold text-foreground">Prolx Limited</p>
            </div>
            <div className="mx-auto h-6 w-px bg-border" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {departments.map((d) => (
                <div key={d.id} className="rounded-xl border bg-background p-3.5 shadow-sm">
                  <div className="border-b pb-2">
                    <p className="text-xs font-bold text-foreground">{d.name}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">Head: {d.head_name || "Unassigned"}</p>
                  </div>
                  <div className="mt-2.5 space-y-1.5">
                    {d.teams.length === 0 ? (
                      <p className="text-[11px] text-muted-foreground">No sub-teams</p>
                    ) : (
                      d.teams.map((t) => (
                        <div key={t.id} className="rounded-lg bg-muted/40 px-2.5 py-1.5 text-[11px]">
                          <p className="font-medium text-foreground">{t.name}</p>
                          <p className="text-muted-foreground">
                            Lead: {t.lead_name || "Unassigned"} · {t.member_count} members
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Team Member & Lead Assignment Drawer */}
      <TeamAssignmentDrawer
        open={Boolean(managingTeam)}
        onOpenChange={(open) => !open && setManagingTeam(null)}
        grant={grant}
        team={managingTeam?.team ?? null}
        departmentName={managingTeam?.departmentName ?? ""}
        allTeams={departments.flatMap((d) =>
          d.teams.map((t) => ({ id: t.id, name: t.name, departmentName: d.name }))
        )}
        employees={assignableEmployees}
        canManage={canManage}
        onMutated={() => onMutated?.()}
      />

      {/* Department Detail Drawer */}
      <Sheet open={Boolean(selectedDept)} onOpenChange={(open) => !open && setSelectedDept(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          {selectedDept && (
            <>
              <SheetHeader className="border-b pb-4">
                <SheetTitle>{selectedDept.name}</SheetTitle>
                <SheetDescription>{selectedDept.description || "Department overview, teams, and members"}</SheetDescription>
              </SheetHeader>
              <div className="mt-5 space-y-5">
                <div className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/20 p-4 text-xs">
                  <div>
                    <p className="text-muted-foreground">Department Head</p>
                    <p className="mt-0.5 font-semibold">{selectedDept.head_name || "Unassigned"}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Corporate Manager</p>
                    <p className="mt-0.5 font-semibold">{selectedDept.corporate_manager_name || "Unassigned"}</p>
                  </div>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Teams ({selectedDept.teams.length})</h4>
                    {canManage && (
                      <Button size="sm" variant="outline" onClick={() => setCreateTeamDept(selectedDept)}>
                        <Plus size={12} className="mr-1" /> Add Team
                      </Button>
                    )}
                  </div>
                  <div className="space-y-2">
                    {selectedDept.teams.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No teams in this department yet.</p>
                    ) : (
                      selectedDept.teams.map((t) => (
                        <div key={t.id} className="flex items-center justify-between gap-2 rounded-xl border p-3 text-xs">
                          <div>
                            <p className="font-semibold text-foreground">{t.name}</p>
                            <p className="text-muted-foreground">
                              Lead: {t.lead_name || "Unassigned"} · {t.member_count} member(s)
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setManagingTeam({ team: t, departmentName: selectedDept.name })}
                          >
                            {canManage ? "Manage Team" : "View Team"}
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Department Members ({selectedDept.members.length})
                  </h4>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {selectedDept.members.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No employees assigned to this department yet.</p>
                    ) : (
                      selectedDept.members.map((m) => (
                        <div key={m.id} className="flex items-center gap-3 rounded-xl border p-2.5 text-xs">
                          <EmployeeAvatar name={m.full_name} src={m.avatar_url} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{m.full_name}</p>
                            <p className="truncate text-muted-foreground">{m.designation || "Team Member"}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {canManage && !selectedDept.is_primary && (
                  <Button variant="outline" size="sm" className="text-red-600" onClick={() => handleArchiveDept(selectedDept.id)} disabled={saving}>
                    <Archive size={13} className="mr-1.5" />
                    Archive Department
                  </Button>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Create / Edit Department Dialog */}
      <Dialog open={createDeptOpen || Boolean(editDept)} onOpenChange={(o) => { if (!o) { setCreateDeptOpen(false); setEditDept(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editDept ? `Edit ${editDept.name}` : "Create Department"}</DialogTitle>
            <DialogDescription>Configure department leadership, description, and accent color.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveDept} className="space-y-3">
            <div>
              <Label htmlFor="dept-name">Department Name</Label>
              <Input id="dept-name" required value={deptName} onChange={(e) => setDeptName(e.target.value)} className="mt-1" />
            </div>
            <div>
              <Label htmlFor="dept-desc">Description</Label>
              <Input id="dept-desc" value={deptDesc} onChange={(e) => setDeptDesc(e.target.value)} className="mt-1" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="dept-head">Department Head</Label>
                <select id="dept-head" value={deptHeadId} onChange={(e) => setDeptHeadId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                  <option value="">Unassigned</option>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
                </select>
              </div>
              <div>
                <Label htmlFor="dept-corp">Corporate Manager</Label>
                <select id="dept-corp" value={deptCorpId} onChange={(e) => setDeptCorpId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                  <option value="">Unassigned</option>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
                </select>
              </div>
            </div>
            <div>
              <Label htmlFor="dept-color">Accent Color</Label>
              <Input id="dept-color" type="color" value={deptColor} onChange={(e) => setDeptColor(e.target.value)} className="mt-1 h-10 w-24 p-1" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setCreateDeptOpen(false); setEditDept(null); }}>Cancel</Button>
              <Button type="submit" disabled={saving} className="bg-[#008C83] text-white hover:bg-[#00736B]">
                {saving && <Loader2 size={14} className="mr-1.5 animate-spin" />}
                Save Department
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Team Dialog */}
      <Dialog open={Boolean(createTeamDept)} onOpenChange={(o) => !o && setCreateTeamDept(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Team in {createTeamDept?.name}</DialogTitle>
            <DialogDescription>Add a specialized team and assign an optional Team Lead.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateTeam} className="space-y-3">
            <div>
              <Label htmlFor="team-name">Team Name</Label>
              <Input id="team-name" required value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="e.g. Full Stack Development" className="mt-1" />
            </div>
            <div>
              <Label htmlFor="team-lead">Team Lead</Label>
              <select id="team-lead" value={teamLeadId} onChange={(e) => setTeamLeadId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                <option value="">Unassigned</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
              </select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateTeamDept(null)}>Cancel</Button>
              <Button type="submit" disabled={saving} className="bg-[#008C83] text-white hover:bg-[#00736B]">
                {saving && <Loader2 size={14} className="mr-1.5 animate-spin" />}
                Create Team
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

