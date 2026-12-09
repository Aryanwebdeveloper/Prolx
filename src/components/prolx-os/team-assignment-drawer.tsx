"use client";

import { useMemo, useState } from "react";
import {
  ArrowRightLeft,
  Check,
  Loader2,
  Search,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  assignEmployeesToTeamAction,
  removeEmployeeFromTeamAction,
  transferEmployeeTeamAction,
  updateTeamLeadAction,
  type AssignableEmployeeOption,
  type DepartmentTeamSummary,
} from "@/app/dashboard/workspaces/org-actions";
import { EmployeeAvatar } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export function TeamAssignmentDrawer({
  open,
  onOpenChange,
  grant,
  team,
  departmentName,
  allTeams,
  employees,
  canManage,
  onMutated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grant: WorkspaceGrant;
  team: DepartmentTeamSummary | null;
  departmentName: string;
  allTeams: { id: string; name: string; departmentName: string }[];
  employees: AssignableEmployeeOption[];
  canManage: boolean;
  onMutated: () => void;
}) {
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [roleInTeam, setRoleInTeam] = useState<"member" | "lead">("member");
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [allowCrossDept, setAllowCrossDept] = useState(false);
  const [transferTarget, setTransferTarget] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const existingMemberIds = useMemo(
    () => new Set((team?.members ?? []).map((m) => m.profile_id)),
    [team?.members]
  );

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (!q) return true;
      return (
        e.full_name.toLowerCase().includes(q) ||
        (e.designation || "").toLowerCase().includes(q) ||
        (e.department_name || "").toLowerCase().includes(q) ||
        e.team_names.some((tn) => tn.toLowerCase().includes(q))
      );
    });
  }, [employees, search]);

  if (!team) return null;

  function togglePick(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleAssign() {
    if (!team || selectedIds.length === 0) return;
    setBusy(true);
    const res = await assignEmployeesToTeamAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      teamId: team.id,
      profileIds: selectedIds,
      roleInTeam,
      effectiveDate,
      allowCrossDepartment: allowCrossDept,
    });
    setBusy(false);
    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success(res.success ?? "Employees assigned to team.");
      setSelectedIds([]);
      onMutated();
      window.location.reload();
    }
  }

  async function handleRemove(profileId: string) {
    if (!team) return;
    setBusy(true);
    const res = await removeEmployeeFromTeamAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      teamId: team.id,
      profileId,
    });
    setBusy(false);
    if ("error" in res && res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Removed from team.");
      onMutated();
      window.location.reload();
    }
  }

  async function handleTransfer(profileId: string) {
    if (!team) return;
    const toTeamId = transferTarget[profileId];
    if (!toTeamId) return;
    setBusy(true);
    const res = await transferEmployeeTeamAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      profileId,
      fromTeamId: team.id,
      toTeamId,
      allowCrossDepartment: true,
    });
    setBusy(false);
    if ("error" in res && res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Employee transferred.");
      onMutated();
      window.location.reload();
    }
  }

  async function handleLeadChange(leadId: string) {
    if (!team) return;
    setBusy(true);
    const res = await updateTeamLeadAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      teamId: team.id,
      leadId: leadId || null,
    });
    setBusy(false);
    if ("error" in res && res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Team Lead updated.");
      onMutated();
      window.location.reload();
    }
  }

  const otherTeams = allTeams.filter((t) => t.id !== team.id);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader className="border-b pb-4">
          <SheetTitle className="flex items-center gap-2">
            <Users className="h-4.5 w-4.5 text-[#008C83]" />
            {team.name}
          </SheetTitle>
          <SheetDescription>
            {departmentName} · Manage Team Lead, assign employees, transfer, or remove members.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-5 space-y-6">
          {/* Team Lead Control */}
          <div className="rounded-xl border bg-muted/20 p-4 space-y-2">
            <Label htmlFor="team-lead-select" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Team Lead
            </Label>
            <select
              id="team-lead-select"
              disabled={!canManage || busy}
              value={team.lead_id ?? ""}
              onChange={(e) => void handleLeadChange(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
            >
              <option value="">Unassigned</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name}
                  {emp.department_name ? ` · ${emp.department_name}` : ""}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-muted-foreground">
              Assigning a Team Lead grants scoped department team access without granting Super Admin permissions.
            </p>
          </div>

          {/* Current Team Members */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Current Team Members ({team.members.length})
            </h4>
            {team.members.length === 0 ? (
              <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">
                No employees assigned to this team yet. Select employees below to assign them.
              </p>
            ) : (
              <div className="space-y-2">
                {team.members.map((m) => (
                  <div
                    key={m.profile_id}
                    className="flex flex-col gap-2 rounded-xl border p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <EmployeeAvatar name={m.full_name} src={m.avatar_url} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate font-semibold text-foreground">{m.full_name}</p>
                          <span className="rounded-full bg-[#008C83]/10 px-2 py-0.5 text-[10px] font-semibold text-[#008C83]">
                            {m.role_in_team === "lead" ? "Team Lead" : "Member"}
                          </span>
                        </div>
                        <p className="truncate text-muted-foreground">
                          {m.designation || "Team Member"}
                          {m.primary_department_name ? ` · ${m.primary_department_name}` : ""}
                        </p>
                      </div>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {otherTeams.length > 0 && (
                          <>
                            <select
                              aria-label={`Transfer ${m.full_name} to team`}
                              value={transferTarget[m.profile_id] ?? ""}
                              onChange={(e) =>
                                setTransferTarget((prev) => ({
                                  ...prev,
                                  [m.profile_id]: e.target.value,
                                }))
                              }
                              className="h-7 max-w-[130px] rounded border border-input bg-background px-1.5 text-[11px]"
                            >
                              <option value="">Transfer…</option>
                              {otherTeams.map((ot) => (
                                <option key={ot.id} value={ot.id}>
                                  {ot.name} ({ot.departmentName})
                                </option>
                              ))}
                            </select>
                            {transferTarget[m.profile_id] && (
                              <Button
                                type="button"
                                size="icon"
                                variant="outline"
                                className="h-7 w-7"
                                disabled={busy}
                                onClick={() => void handleTransfer(m.profile_id)}
                                title="Confirm Transfer"
                              >
                                <ArrowRightLeft className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </>
                        )}
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-red-600 hover:text-red-700"
                          disabled={busy}
                          onClick={() => void handleRemove(m.profile_id)}
                          title="Remove from team"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Assign Employees to Team */}
          {canManage && (
            <div className="space-y-3 rounded-xl border p-4">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <UserPlus className="h-3.5 w-3.5 text-[#008C83]" />
                  Assign Employees to Team
                </h4>
                {selectedIds.length > 0 && (
                  <span className="rounded-full bg-[#008C83]/15 px-2 py-0.5 text-[11px] font-semibold text-[#008C83]">
                    {selectedIds.length} selected
                  </span>
                )}
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by name, designation, department, or team…"
                  className="h-9 pl-8 text-xs"
                />
              </div>

              <div className="max-h-56 divide-y overflow-y-auto rounded-lg border">
                {filteredCandidates.map((emp) => {
                  const picked = selectedIds.includes(emp.id);
                  const alreadyInTeam = existingMemberIds.has(emp.id);
                  const isCrossDept =
                    Boolean(emp.department_id) && emp.department_id !== team.department_id;
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => togglePick(emp.id)}
                      className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/40 ${
                        picked ? "bg-[#008C83]/10" : ""
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <EmployeeAvatar name={emp.full_name} src={emp.avatar_url} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {emp.full_name}
                            {alreadyInTeam && (
                              <span className="ml-1.5 text-[10px] font-normal text-[#008C83]">
                                (In team)
                              </span>
                            )}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {emp.designation || "Staff"} · {emp.department_name || "Unassigned Dept"}
                            {emp.team_names.length > 0 ? ` · Teams: ${emp.team_names.join(", ")}` : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isCrossDept && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            Cross-Dept
                          </span>
                        )}
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded border ${
                            picked
                              ? "border-[#008C83] bg-[#008C83] text-white"
                              : "border-muted-foreground/40"
                          }`}
                        >
                          {picked && <Check className="h-3 w-3" />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="assign-role" className="text-xs">Team Role</Label>
                  <select
                    id="assign-role"
                    value={roleInTeam}
                    onChange={(e) => setRoleInTeam(e.target.value as "member" | "lead")}
                    className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    <option value="member">Team Member</option>
                    <option value="lead">Team Lead</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor="assign-date" className="text-xs">Effective Date</Label>
                  <Input
                    id="assign-date"
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="mt-1 h-9 text-xs"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={allowCrossDept}
                  onChange={(e) => setAllowCrossDept(e.target.checked)}
                />
                Authorize cross-department assignment (if any selected employee belongs to another department)
              </label>

              <Button
                type="button"
                disabled={busy || selectedIds.length === 0}
                onClick={handleAssign}
                className="w-full bg-[#008C83] text-white hover:bg-[#00736B]"
              >
                {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Save Assignment ({selectedIds.length})
              </Button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
