"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  Globe,
  LayoutGrid,
  List,
  Loader2,
  MailPlus,
  Search,
  Shield,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  bulkAssignPeopleAction,
  createOrInviteUserAction,
  getPeopleDirectoryAction,
  getPeopleStatsAction,
  type PeopleDirectoryRow,
  type PeopleStats,
} from "@/app/dashboard/workspaces/people-actions";
import { ManageUserDrawer } from "@/components/prolx-os/manage-user-drawer";
import { WORKSPACE_GRANTS_BROADCAST_CHANNEL } from "@/components/prolx-os/workspace-controls";
import { EmployeeAvatar, EmptyState, MetricCard, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatRoleLabel,
  workspaceTitles,
  type Workspace,
  type WorkspaceGrant,
} from "@/lib/prolx-os/workspaces";
import { cn } from "@/lib/utils";

type PeopleTab =
  | "overview"
  | "active"
  | "pending"
  | "invited"
  | "all"
  | "suspended"
  | "former"
  | "clients"
  | "public_team";

const PEOPLE_TABS: { id: PeopleTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "active", label: "Active Employees" },
  { id: "pending", label: "Pending Approvals" },
  { id: "invited", label: "Invitations" },
  { id: "all", label: "All Accounts" },
  { id: "suspended", label: "Suspended Accounts" },
  { id: "former", label: "Former Employees" },
  { id: "clients", label: "Clients" },
  { id: "public_team", label: "Public Team Profiles" },
];

export function PeopleManagement({
  grant,
  currentUserId,
  canGrantWorkspaces,
  initialRows,
  initialTotalCount,
  initialStats,
  departments,
  teams,
  managers,
  offices,
  schedules,
  initialTab = "active",
}: {
  grant: WorkspaceGrant;
  currentUserId: string;
  canGrantWorkspaces?: boolean;
  initialRows: PeopleDirectoryRow[];
  initialTotalCount: number;
  initialStats: PeopleStats | null;
  departments: { id: string; name: string }[];
  teams: { id: string; name: string; department_id: string }[];
  managers: { id: string; full_name: string }[];
  offices: { id: string; name: string }[];
  schedules: { id: string; name: string }[];
  initialTab?: PeopleTab;
}) {
  const [tab, setTab] = useState<PeopleTab>(initialTab);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");

  const [rows, setRows] = useState<PeopleDirectoryRow[]>(initialRows);
  const [totalCount, setTotalCount] = useState(initialTotalCount);
  const [stats, setStats] = useState<PeopleStats | null>(initialStats);
  const [loading, setLoading] = useState(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkDeptId, setBulkDeptId] = useState(departments[0]?.id ?? "");
  const [bulkWorkspace, setBulkWorkspace] = useState<Workspace>("staff");

  const [managingPerson, setManagingPerson] = useState<PeopleDirectoryRow | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addMode, setAddMode] = useState<"invite" | "create">("invite");
  const [addName, setAddName] = useState("");
  const [addEmail, setAddEmail] = useState("");
  const [addPassword, setAddPassword] = useState("");
  const [addRole, setAddRole] = useState<"staff" | "hr_manager" | "project_manager" | "team_lead" | "client" | "admin">("staff");
  const [addDeptId, setAddDeptId] = useState(departments[0]?.id ?? "");
  const [addDesignation, setAddDesignation] = useState("");
  const [addWorkspaces, setAddWorkspaces] = useState<("staff" | "hr" | "management" | "team" | "sales" | "finance" | "executive")[]>([]);
  const [addSaving, setAddSaving] = useState(false);

  const isExecutive = canGrantWorkspaces ?? grant.workspace === "executive";

  function broadcastGrantsSync() {
    if (typeof BroadcastChannel !== "undefined") {
      try {
        const ch = new BroadcastChannel(WORKSPACE_GRANTS_BROADCAST_CHANNEL);
        ch.postMessage({ type: "grants_updated", ts: Date.now() });
        ch.close();
      } catch {
        // ignore
      }
    }
  }

  const refreshData = useCallback(async () => {
    setLoading(true);
    const [dirRes, statsRes] = await Promise.all([
      getPeopleDirectoryAction({
        orgId: grant.organization_id,
        workspace: grant.workspace,
        tab,
        search,
        departmentId: deptFilter,
        role: roleFilter,
        status: statusFilter,
        page,
        limit: 25,
      }),
      getPeopleStatsAction(grant.organization_id, grant.workspace),
    ]);
    setLoading(false);
    if (dirRes.error) toast.error(dirRes.error);
    else {
      setRows(dirRes.rows);
      setTotalCount(dirRes.totalCount);
    }
    if (statsRes.data) setStats(statsRes.data);
  }, [grant.organization_id, grant.workspace, tab, search, deptFilter, roleFilter, statusFilter, page]);

  useEffect(() => {
    const t = setTimeout(() => {
      void refreshData();
    }, 200);
    return () => clearTimeout(t);
  }, [refreshData]);

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleAllVisible() {
    if (selectedIds.length === rows.length) setSelectedIds([]);
    else setSelectedIds(rows.map((r) => r.id));
  }

  async function handleBulkDepartment() {
    if (!bulkDeptId || selectedIds.length === 0) return;
    const res = await bulkAssignPeopleAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      profileIds: selectedIds,
      action: "department",
      departmentId: bulkDeptId,
    });
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Department assigned.");
      setSelectedIds([]);
      void refreshData();
    }
  }

  async function handleBulkWorkspace() {
    if (selectedIds.length === 0) return;
    const res = await bulkAssignPeopleAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      profileIds: selectedIds,
      action: "workspace",
      targetWorkspace: bulkWorkspace,
      departmentId: bulkWorkspace === "team" ? bulkDeptId : null,
    });
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Workspace assigned.");
      setSelectedIds([]);
      broadcastGrantsSync();
      void refreshData();
    }
  }

  function exportCsv() {
    const headers = ["Employee ID", "Full Name", "Email", "Role", "Designation", "Department", "Status", "Joining Date", "Public Website"];
    const csvRows = [
      headers.join(","),
      ...rows.map((r) =>
        [
          r.employee_code || "",
          `"${(r.full_name || "").replaceAll('"', '""')}"`,
          r.email || "",
          formatRoleLabel(r.role),
          `"${(r.designation || "").replaceAll('"', '""')}"`,
          `"${(r.department_name || "Unassigned").replaceAll('"', '""')}"`,
          r.status,
          r.joining_date || "",
          r.public_visible ? "Published" : "Hidden",
        ].join(",")
      ),
    ];
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `prolx-people-${tab}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCreateOrInvite(e: React.FormEvent) {
    e.preventDefault();
    setAddSaving(true);
    const res = await createOrInviteUserAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      mode: addMode,
      email: addEmail,
      fullName: addName,
      password: addMode === "create" ? addPassword : undefined,
      role: addRole,
      departmentId: addRole === "client" ? null : addDeptId || null,
      designation: addDesignation || null,
      workspaces: addRole === "client" ? undefined : addWorkspaces,
    });
    setAddSaving(false);
    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success(res.success ?? "User added.");
      setAddOpen(false);
      setAddName("");
      setAddEmail("");
      setAddPassword("");
      setAddDesignation("");
      setAddWorkspaces([]);
      broadcastGrantsSync();
      void refreshData();
    }
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / 25));

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5 rounded-xl border bg-card p-1.5 shadow-sm">
          {PEOPLE_TABS.map((t) => {
            const badge =
              t.id === "pending" && stats?.pendingApprovals
                ? stats.pendingApprovals
                : t.id === "invited" && stats?.invitedAccounts
                  ? stats.invitedAccounts
                  : null;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setPage(1);
                  setSelectedIds([]);
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors",
                  tab === t.id
                    ? "bg-[#008C83] text-white shadow-sm"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <span>{t.label}</span>
                {badge !== null && (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px]",
                      tab === t.id ? "bg-white/20 text-white" : "bg-amber-100 text-amber-800"
                    )}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={exportCsv}>
            <Download size={14} className="mr-1.5" />
            Export CSV
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setAddMode("invite");
              setAddOpen(true);
            }}
            className="bg-[#008C83] text-white hover:bg-[#00736B]"
          >
            <UserPlus size={14} className="mr-1.5" />
            Add / Invite User
          </Button>
        </div>
      </div>

      {/* Overview / Real Statistics */}
      {stats && (tab === "overview" || tab === "active" || tab === "pending") && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Active Employees"
            value={stats.activeEmployees}
            subtitle={`${stats.clientsCount} active/pending clients excluded`}
            icon={Users}
          />
          <MetricCard
            label="Pending Approvals"
            value={stats.pendingApprovals}
            subtitle={`${stats.invitedAccounts} invited · ${stats.suspendedAccounts} suspended`}
            icon={UserCheck}
            accent={stats.pendingApprovals > 0 ? "warning" : "brand"}
          />
          <MetricCard
            label="Unassigned Departments"
            value={stats.unassignedDepartmentCount}
            subtitle={`${stats.missingEmployeeIdCount} missing Employee ID`}
            icon={AlertTriangle}
            accent={stats.unassignedDepartmentCount > 0 ? "warning" : "attendance"}
          />
          <MetricCard
            label="Public Team Profiles"
            value={stats.publicPublishedCount}
            subtitle={`${stats.publicPendingCount} hidden / pending review`}
            icon={Globe}
          />
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, email, PRX ID, dept, role..."
              className="h-9 pl-8"
              aria-label="Search all authorized accounts"
            />
          </div>

          <select
            value={deptFilter}
            onChange={(e) => {
              setDeptFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by department"
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>

          <select
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by role"
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
          >
            <option value="all">All Roles &amp; Workspaces</option>
            <option value="staff">Employee / Staff</option>
            <option value="hr">Human Resources</option>
            <option value="management">Corporate Management</option>
            <option value="team">Department Head / Team Lead</option>
            <option value="sales">Sales &amp; CRM</option>
            <option value="finance">Finance &amp; Accounts</option>
            <option value="admin">CEO / Super Admin</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by account status"
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="pending">Pending Approval</option>
            <option value="invited">Invited</option>
            <option value="suspended">Suspended</option>
            <option value="rejected">Rejected</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{totalCount} total</span>
          <div className="inline-flex rounded-lg border bg-muted/40 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-label="List view"
              className={cn("rounded-md p-1.5", viewMode === "list" ? "bg-background shadow-sm" : "text-muted-foreground")}
            >
              <List size={15} />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-label="Grid view"
              className={cn("rounded-md p-1.5", viewMode === "grid" ? "bg-background shadow-sm" : "text-muted-foreground")}
            >
              <LayoutGrid size={15} />
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#008C83]/30 bg-[#008C83]/5 px-4 py-2.5">
          <span className="text-xs font-semibold text-[#008C83]">{selectedIds.length} selected</span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkDeptId}
              onChange={(e) => setBulkDeptId(e.target.value)}
              className="h-8 rounded-md border bg-background px-2 text-xs"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <Button size="sm" variant="outline" onClick={handleBulkDepartment}>
              <Building2 size={13} className="mr-1" />
              Assign Department
            </Button>

            {isExecutive && (
              <>
                <select
                  value={bulkWorkspace}
                  onChange={(e) => setBulkWorkspace(e.target.value as Workspace)}
                  className="h-8 rounded-md border bg-background px-2 text-xs"
                >
                  <option value="hr">Human Resources</option>
                  <option value="management">Corporate Management</option>
                  <option value="team">Department Head</option>
                  <option value="sales">Sales &amp; CRM</option>
                  <option value="finance">Finance &amp; Accounts</option>
                </select>
                <Button size="sm" variant="outline" onClick={handleBulkWorkspace}>
                  <Shield size={13} className="mr-1" />
                  Grant Workspace
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Directory List / Grid */}
      {loading && rows.length === 0 ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-[#008C83]" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No matching accounts"
          description="Adjust your search query, tab, or filters to view other people."
        />
      ) : viewMode === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((p) => (
            <div key={p.id} className="flex flex-col justify-between rounded-xl border bg-card p-4 shadow-sm">
              <div>
                <div className="flex items-start gap-3">
                  <EmployeeAvatar name={p.full_name || p.email || "User"} src={p.avatar_url} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-semibold text-foreground">{p.full_name || "Unnamed User"}</p>
                      <StatusBadge status={p.status} />
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{p.designation || formatRoleLabel(p.role)}</p>
                    <p className="truncate text-xs text-muted-foreground">{p.email}</p>
                    {p.employee_code && (
                      <span className="mt-1 inline-block rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium">
                        {p.employee_code}
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {Array.from(new Set([...(p.role !== "client" && p.status === "active" ? ["staff"] : []), ...p.workspaces])).map((ws) => (
                    <span key={ws} className="rounded-full bg-[#008C83]/10 px-2 py-0.5 text-[10px] font-medium text-[#008C83]">
                      {workspaceTitles[ws as Workspace] ?? formatRoleLabel(ws)}
                    </span>
                  ))}
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs">
                <span className="truncate text-muted-foreground">{p.department_name || "Unassigned"}</span>
                <Button size="sm" variant="outline" onClick={() => setManagingPerson(p)}>
                  Manage User
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <th className="w-10 px-3 py-3">
                  <input type="checkbox" checked={rows.length > 0 && selectedIds.length === rows.length} onChange={toggleAllVisible} aria-label="Select all" className="accent-[#008C83]" />
                </th>
                <th className="px-3 py-3">Person</th>
                <th className="px-3 py-3">Employee ID</th>
                <th className="px-3 py-3">Department &amp; Teams</th>
                <th className="px-3 py-3">Workspaces</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Public</th>
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((p) => {
                const effectiveWs = Array.from(
                  new Set([
                    ...(p.status === "active" && p.role !== "client" ? ["staff"] : []),
                    ...(p.status === "active" && p.role === "admin" ? ["executive"] : []),
                    ...(p.status === "active" && p.role === "client" ? ["client"] : []),
                    ...p.workspaces,
                  ])
                );
                return (
                  <tr key={p.id} className="transition-colors hover:bg-muted/25">
                    <td className="px-3 py-3">
                      <input type="checkbox" checked={selectedIds.includes(p.id)} onChange={() => toggleSelect(p.id)} aria-label={`Select ${p.full_name || p.email}`} className="accent-[#008C83]" />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2.5">
                        <EmployeeAvatar name={p.full_name || p.email || "User"} src={p.avatar_url} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{p.full_name || "Unnamed User"}</p>
                          <p className="truncate text-xs text-muted-foreground">{p.email}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{p.designation || formatRoleLabel(p.role)}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-foreground">
                      {p.employee_code || <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="px-3 py-3 text-xs">
                      <p className="font-medium text-foreground">{p.department_name || <span className="text-amber-600">Unassigned</span>}</p>
                      {p.team_names.length > 0 && (
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{p.team_names.join(", ")}</p>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {effectiveWs.length === 0 ? (
                          <span className="text-xs text-muted-foreground">None</span>
                        ) : (
                          effectiveWs.map((ws) => (
                            <span key={ws} className="inline-flex items-center gap-1 rounded-full bg-[#008C83]/10 px-2 py-0.5 text-[11px] font-medium text-[#008C83]">
                              <ShieldCheck size={10} />
                              {workspaceTitles[ws as Workspace] ?? formatRoleLabel(ws)}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-3 py-3 text-xs">
                      {p.public_visible ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          <Globe size={10} /> Published
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Hidden</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => setManagingPerson(p)}>
                        Manage User
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {page} of {totalPages} ({totalCount} records)
          </span>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ChevronLeft size={14} />
            </Button>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
              <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      )}

      {/* Manage User Drawer */}
      <ManageUserDrawer
        open={Boolean(managingPerson)}
        onOpenChange={(open) => !open && setManagingPerson(null)}
        person={managingPerson}
        grant={grant}
        currentUserId={currentUserId}
        canGrantWorkspaces={isExecutive}
        departments={departments}
        teams={teams}
        managers={managers}
        offices={offices}
        schedules={schedules}
        onMutated={refreshData}
      />

      {/* Add / Invite User Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add or Invite User</DialogTitle>
            <DialogDescription>
              Send an email invitation or create an active authorized employee account with an automatic Employee ID.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateOrInvite} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAddMode("invite")}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-lg border p-2.5 text-xs font-semibold",
                  addMode === "invite" ? "border-[#008C83] bg-[#008C83]/10 text-[#008C83]" : "text-muted-foreground"
                )}
              >
                <MailPlus size={14} />
                Invite via Email
              </button>
              <button
                type="button"
                onClick={() => setAddMode("create")}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-lg border p-2.5 text-xs font-semibold",
                  addMode === "create" ? "border-[#008C83] bg-[#008C83]/10 text-[#008C83]" : "text-muted-foreground"
                )}
              >
                <UserPlus size={14} />
                Create Account Directly
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="add-name">Full Name</Label>
                <Input id="add-name" required value={addName} onChange={(e) => setAddName(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label htmlFor="add-email">Work Email</Label>
                <Input id="add-email" type="email" required value={addEmail} onChange={(e) => setAddEmail(e.target.value)} className="mt-1" />
              </div>
              {addMode === "create" && (
                <div className="sm:col-span-2">
                  <Label htmlFor="add-pass">Initial Password (min 8 chars)</Label>
                  <Input id="add-pass" type="password" required minLength={8} value={addPassword} onChange={(e) => setAddPassword(e.target.value)} className="mt-1" />
                </div>
              )}
              <div>
                <Label htmlFor="add-role">Base Account Role</Label>
                <select id="add-role" value={addRole} onChange={(e) => setAddRole(e.target.value as any)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                  <option value="staff">Employee / Staff</option>
                  <option value="team_lead">Department Head</option>
                  <option value="hr_manager">Human Resources</option>
                  <option value="project_manager">Corporate Management</option>
                  <option value="client">Client</option>
                  {isExecutive && <option value="admin">CEO / Super Admin</option>}
                </select>
              </div>
              {addRole !== "client" && (
                <div>
                  <Label htmlFor="add-dept">Primary Department</Label>
                  <select id="add-dept" value={addDeptId} onChange={(e) => setAddDeptId(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm">
                    <option value="">Unassigned</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="sm:col-span-2">
                <Label htmlFor="add-desig">Designation</Label>
                <Input id="add-desig" value={addDesignation} onChange={(e) => setAddDesignation(e.target.value)} placeholder="e.g. Full Stack Developer" className="mt-1" />
              </div>
              {isExecutive && addRole !== "client" && (
                <div className="sm:col-span-2 space-y-1.5 rounded-lg border p-3">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Additional Authorized Workspaces (Optional)
                  </Label>
                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    {(["hr", "management", "team", "sales", "finance"] as const).map((ws) => {
                      const checked = addWorkspaces.includes(ws);
                      return (
                        <label key={ws} className="flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs hover:bg-muted/40">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setAddWorkspaces((prev) =>
                                e.target.checked ? [...prev, ws] : prev.filter((item) => item !== ws)
                              )
                            }
                          />
                          <span>{workspaceTitles[ws]}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={addSaving} className="bg-[#008C83] text-white hover:bg-[#00736B]">
                {addSaving && <Loader2 size={14} className="mr-1.5 animate-spin" />}
                {addMode === "invite" ? "Send Invitation" : "Create Account"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
