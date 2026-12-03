"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Layers,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  allocateLeaveV2,
  assignLeavePolicyV2,
  bulkAllocateLeaveV2,
  recordHrManualLeave,
  reviewLeaveRequestV2,
  runLeaveAllocationNowAction,
  saveLeavePolicyV2,
  saveLeaveTypeV2,
  toggleDefaultAutoAllocationAction,
} from "@/app/dashboard/workspaces/leave-actions";
import { ExportCsvButton } from "@/components/prolx-os/export-csv-button";
import { EmployeeAvatar, EmptyState, MetricCard, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { formatLeaveDuration, type LeaveDashboardPayload } from "@/lib/prolx-os/leave";
import { cn } from "@/lib/utils";

type HrLeaveTab =
  | "overview"
  | "requests"
  | "allocations"
  | "balances"
  | "calendar"
  | "policies"
  | "reports"
  | "settings";

export function LeaveHrDashboard({
  orgId,
  workspace,
  data,
  dailyMinutes = 480,
}: {
  orgId: string;
  workspace: string;
  data: LeaveDashboardPayload;
  dailyMinutes?: number;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<HrLeaveTab>("overview");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Individual Allocation State
  const [allocProfileId, setAllocProfileId] = useState(data.team_balances[0]?.profile_id || "");
  const [allocTypeId, setAllocTypeId] = useState(data.types.find((t) => t.tracks_balance)?.id || "");
  const [allocHours, setAllocHours] = useState("112");
  const [allocKind, setAllocKind] = useState<"annual" | "initial" | "accrual" | "carry_forward" | "compensatory" | "adjustment">("annual");
  const [allocReason, setAllocReason] = useState("Annual leave entitlement allocation");

  // Bulk Allocation State
  const [bulkCategory, setBulkCategory] = useState<string>("all");
  const [bulkTypeId, setBulkTypeId] = useState(data.types.find((t) => t.tracks_balance)?.id || "");
  const [bulkHours, setBulkHours] = useState("112");
  const [bulkReason, setBulkReason] = useState("Annual leave entitlement bulk allocation");
  const [bulkPreviewOpen, setBulkPreviewOpen] = useState(false);

  // HR Manual Leave State
  const [manualProfileId, setManualProfileId] = useState(data.team_balances[0]?.profile_id || "");
  const [manualTypeId, setManualTypeId] = useState(data.types[0]?.id || "");
  const [manualFrom, setManualFrom] = useState(new Date().toISOString().slice(0, 10));
  const [manualTo, setManualTo] = useState(new Date().toISOString().slice(0, 10));
  const [manualMode, setManualMode] = useState<"full_day" | "half_day">("full_day");
  const [manualReason, setManualReason] = useState("");
  const [manualDeduct, setManualDeduct] = useState(true);

  // Leave Type Form State
  const [newTypeName, setNewTypeName] = useState("");
  const [newTypeCode, setNewTypeCode] = useState("");
  const [newTypePaid, setNewTypePaid] = useState(true);
  const [newTypeTracks, setNewTypeTracks] = useState(true);
  const [newTypeDays, setNewTypeDays] = useState("14");
  const [newTypeWorkflow, setNewTypeWorkflow] = useState<"manager_then_hr" | "hr_only" | "manager_only" | "auto">("manager_then_hr");
  const [newTypeRequiresDoc, setNewTypeRequiresDoc] = useState(false);

  // Leave Policy Form State
  const [policyName, setPolicyName] = useState("");
  const [policyEmpTypes, setPolicyEmpTypes] = useState<string[]>(["full_time"]);
  const [policyProration, setPolicyProration] = useState(true);
  const [assignProfileId, setAssignProfileId] = useState(data.team_balances[0]?.profile_id || "");
  const [assignPolicyId, setAssignPolicyId] = useState(data.policies[0]?.id || "");
  const [allocPreview, setAllocPreview] = useState<any>(null);

  const filteredRequests = useMemo(() => {
    return data.requests.filter((r) => {
      const matchStatus = statusFilter === "all" || r.status === statusFilter;
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        (r.employee_name || "").toLowerCase().includes(q) ||
        r.leave_type_name.toLowerCase().includes(q) ||
        (r.department_name || "").toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [data.requests, statusFilter, search]);

  const bulkEligibleEmployees = useMemo(() => {
    return data.team_balances.filter((e) => bulkCategory === "all" || e.employment_type === bulkCategory);
  }, [data.team_balances, bulkCategory]);

  const handleReview = async (
    requestId: string,
    action: "hr_approve" | "hr_reject" | "request_clarification" | "approve_cancellation"
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await reviewLeaveRequestV2({ orgId, workspace, requestId, action });
      if (!res.ok) setFeedback({ type: "err", text: res.error || "Review failed." });
      else {
        setFeedback({ type: "ok", text: `Leave request ${action.replace(/_/g, " ")} completed.` });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleIndividualAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const mins = Math.round(Number(allocHours) * 60);
      const res = await allocateLeaveV2({
        orgId,
        workspace,
        profileId: allocProfileId,
        leaveTypeId: allocTypeId,
        year: data.year,
        minutes: mins,
        kind: allocKind,
        reason: allocReason,
      });
      if (!res.ok) setFeedback({ type: "err", text: res.error || "Allocation failed." });
      else {
        setFeedback({ type: "ok", text: `Allocated ${allocHours} hours successfully.` });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleBulkAllocate = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const mins = Math.round(Number(bulkHours) * 60);
      const res = await bulkAllocateLeaveV2({
        orgId,
        workspace,
        profileIds: bulkEligibleEmployees.map((e) => e.profile_id),
        leaveTypeId: bulkTypeId,
        year: data.year,
        minutes: mins,
        kind: "annual",
        reason: bulkReason,
      });
      if (!res.ok) setFeedback({ type: "err", text: res.error || "Bulk allocation failed." });
      else {
        setBulkPreviewOpen(false);
        setFeedback({
          type: "ok",
          text: `Bulk allocation complete: ${res.result?.allocated ?? 0} allocated, ${res.result?.skipped ?? 0} skipped (duplicates/ineligible).`,
        });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLeaveType = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await saveLeaveTypeV2({
        orgId,
        workspace,
        payload: {
          name: newTypeName,
          code: newTypeCode || null,
          is_paid: newTypePaid,
          tracks_balance: newTypeTracks,
          annual_entitlement_minutes: Math.round(Number(newTypeDays || 0) * dailyMinutes),
          approval_workflow: newTypeWorkflow,
          requires_document: newTypeRequiresDoc,
        },
      });
      if (!res.ok) setFeedback({ type: "err", text: res.error || "Failed to save leave type." });
      else {
        setNewTypeName("");
        setNewTypeCode("");
        setFeedback({ type: "ok", text: "Leave category saved." });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await saveLeavePolicyV2({
        orgId,
        workspace,
        payload: {
          name: policyName,
          applicable_employment_types: policyEmpTypes,
          proration_enabled: policyProration,
        },
      });
      if (!res.ok) setFeedback({ type: "err", text: res.error || "Failed to save leave policy." });
      else {
        setPolicyName("");
        setFeedback({ type: "ok", text: "Leave policy created." });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAssignPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await assignLeavePolicyV2({
        orgId,
        workspace,
        profileId: assignProfileId,
        policyId: assignPolicyId,
      });
      if (!res.ok) setFeedback({ type: "err", text: res.error || "Failed to assign policy." });
      else {
        setFeedback({ type: "ok", text: "Leave policy assigned to employee." });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleManualLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await recordHrManualLeave({
        orgId,
        workspace,
        profileId: manualProfileId,
        leaveTypeId: manualTypeId,
        from: manualFrom,
        to: manualTo,
        mode: manualMode,
        reason: manualReason || "HR manual leave entry",
        deductBalance: manualDeduct,
      });
      if (!res.ok) setFeedback({ type: "err", text: res.error || "Manual leave recording failed." });
      else {
        setManualReason("");
        setFeedback({ type: "ok", text: "Leave recorded and attendance reconciled." });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: HrLeaveTab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "requests", label: "Leave Requests" },
    { id: "allocations", label: "Leave Allocations" },
    { id: "balances", label: "Employee Balances" },
    { id: "calendar", label: "Leave Calendar" },
    { id: "policies", label: "Leave Policies" },
    { id: "reports", label: "Reports" },
    { id: "settings", label: "Settings" },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5 rounded-xl border bg-card p-1.5 shadow-sm">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              tab === t.id
                ? "bg-[#008C83] text-white shadow-sm"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={cn(
            "flex items-center gap-2 rounded-xl border px-4 py-3 text-sm",
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
          )}
        >
          {feedback.type === "ok" ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 1. OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <MetricCard label="On Leave Today" value={data.hr_stats.on_leave_today ?? 0} icon={Users} accent="brand" />
            <MetricCard label="Pending Requests" value={data.hr_stats.pending_requests ?? 0} icon={ClipboardList} accent="warning" />
            <MetricCard label="Upcoming (30d)" value={data.hr_stats.upcoming_leave ?? 0} icon={Calendar} accent="projects" />
            <MetricCard label="Approved This Month" value={data.hr_stats.approved_this_month ?? 0} icon={CheckCircle2} accent="attendance" />
            <MetricCard label="Missing Leave Policy" value={data.hr_stats.missing_policy_count ?? 0} icon={AlertTriangle} accent="danger" />
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap gap-2 rounded-2xl border bg-card p-4 shadow-sm">
            <Button size="sm" className="bg-[#008C83] text-white hover:bg-[#00756D]" onClick={() => setTab("allocations")}>
              <UserPlus size={14} className="mr-1.5" /> Allocate Leave
            </Button>
            <Button size="sm" variant="outline" onClick={() => setTab("policies")}>
              <Layers size={14} className="mr-1.5" /> Create Leave Policy
            </Button>
            <Button size="sm" variant="outline" onClick={() => setTab("balances")}>
              <Plus size={14} className="mr-1.5" /> Record Employee Leave
            </Button>
            <Button size="sm" variant="outline" onClick={() => setTab("requests")}>
              <ShieldCheck size={14} className="mr-1.5" /> Review Requests
            </Button>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-foreground">Department Leave Usage ({data.year})</h3>
              <div className="mt-4 h-64">
                {data.dept_breakdown.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No approved leave usage recorded for {data.year}.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.dept_breakdown}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                      <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="hours_used" name="Hours Used" fill="#008C83" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-foreground">Pending Approval Queue</h3>
              <div className="mt-3 space-y-2.5">
                {data.requests.filter((r) => ["pending", "manager_approved", "cancellation_requested"].includes(r.status)).length === 0 ? (
                  <p className="text-xs text-muted-foreground">All leave requests are up to date.</p>
                ) : (
                  data.requests
                    .filter((r) => ["pending", "manager_approved", "cancellation_requested"].includes(r.status))
                    .slice(0, 6)
                    .map((r) => (
                      <div key={r.id} className="flex items-center justify-between gap-3 rounded-xl border p-3">
                        <div>
                          <p className="text-sm font-semibold text-foreground">{r.employee_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {r.leave_type_name} · {r.starts_on} → {r.ends_on} ({r.hours} h)
                          </p>
                        </div>
                        {!r.is_own && (
                          <div className="flex gap-1.5">
                            <Button
                              size="sm"
                              disabled={busy}
                              className="bg-[#008C83] text-white hover:bg-[#00756D]"
                              onClick={() => handleReview(r.id, r.status === "cancellation_requested" ? "approve_cancellation" : "hr_approve")}
                            >
                              Approve
                            </Button>
                            {r.status !== "cancellation_requested" && (
                              <Button size="sm" variant="outline" disabled={busy} onClick={() => handleReview(r.id, "hr_reject")}>
                                Reject
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. LEAVE REQUESTS */}
      {tab === "requests" && (
        <div className="rounded-2xl border bg-card shadow-sm">
          <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee, type, department..."
                className="w-full rounded-xl border bg-background py-2 pl-9 pr-3 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border bg-background px-3 py-2 text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="manager_approved">Manager Approved</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="cancellation_requested">Cancellation Requested</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
          {filteredRequests.length === 0 ? (
            <div className="p-6">
              <EmptyState icon={ClipboardList} title="No matching leave requests" description="Adjust your search or status filter." />
            </div>
          ) : (
            <div className="divide-y">
              {filteredRequests.map((r) => (
                <div key={r.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{r.employee_name}</span>
                      <span className="text-xs text-muted-foreground">{r.department_name || r.designation || ""}</span>
                      <StatusBadge status={r.status} />
                      {r.is_hr_manual && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700">HR Recorded</span>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {r.leave_type_name} · {r.starts_on} → {r.ends_on} · {formatLeaveDuration(r.requested_minutes, dailyMinutes)}
                    </p>
                    {r.reason && <p className="text-xs text-foreground/80">Reason: {r.reason}</p>}
                  </div>
                  {!r.is_own && ["pending", "manager_approved", "clarification_requested", "cancellation_requested"].includes(r.status) && (
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        disabled={busy}
                        className="bg-[#008C83] text-white hover:bg-[#00756D]"
                        onClick={() => handleReview(r.id, r.status === "cancellation_requested" ? "approve_cancellation" : "hr_approve")}
                      >
                        <CheckCircle2 size={13} className="mr-1" />
                        {r.status === "cancellation_requested" ? "Confirm Cancel" : "Approve"}
                      </Button>
                      {r.status !== "cancellation_requested" && (
                        <>
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => handleReview(r.id, "request_clarification")}>
                            Clarify
                          </Button>
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => handleReview(r.id, "hr_reject")}>
                            <XCircle size={13} className="mr-1" /> Reject
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. LEAVE ALLOCATIONS */}
      {tab === "allocations" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form onSubmit={handleIndividualAllocate} className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-foreground">Individual Leave Allocation ({data.year})</h3>
            <div>
              <label className="mb-1 block text-xs font-semibold">Employee</label>
              <select value={allocProfileId} onChange={(e) => setAllocProfileId(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm" required>
                {data.team_balances.map((e) => (
                  <option key={e.profile_id} value={e.profile_id}>
                    {e.full_name || e.email} {e.designation ? `· ${e.designation}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Leave Type</label>
                <select value={allocTypeId} onChange={(e) => setAllocTypeId(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm" required>
                  {data.types.filter((t) => t.tracks_balance).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Allocation Kind</label>
                <select value={allocKind} onChange={(e) => setAllocKind(e.target.value as typeof allocKind)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm">
                  <option value="annual">Annual Allocation</option>
                  <option value="initial">Initial Allocation</option>
                  <option value="accrual">Accrual</option>
                  <option value="carry_forward">Carry Forward</option>
                  <option value="compensatory">Compensatory Credit</option>
                  <option value="adjustment">Authorized Adjustment</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Hours to Allocate</label>
              <input type="number" step="0.5" value={allocHours} onChange={(e) => setAllocHours(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm" required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Reason (Audit Trail)</label>
              <input type="text" value={allocReason} onChange={(e) => setAllocReason(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm" required />
            </div>
            <Button type="submit" disabled={busy} className="bg-[#008C83] text-white hover:bg-[#00756D]">
              Allocate Leave
            </Button>
          </form>

          <div className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-foreground">Bulk Leave Allocation ({data.year})</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Target Group</label>
                <select value={bulkCategory} onChange={(e) => setBulkCategory(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm">
                  <option value="all">All Active Employees ({data.team_balances.length})</option>
                  <option value="full_time">Full-Time</option>
                  <option value="part_time">Part-Time</option>
                  <option value="intern">Interns / Trainees</option>
                  <option value="contractor">Contractors</option>
                  <option value="remote">Remote</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Leave Type</label>
                <select value={bulkTypeId} onChange={(e) => setBulkTypeId(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm">
                  {data.types.filter((t) => t.tracks_balance).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Hours per Employee</label>
              <input type="number" step="0.5" value={bulkHours} onChange={(e) => setBulkHours(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Reason</label>
              <input type="text" value={bulkReason} onChange={(e) => setBulkReason(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm" />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setBulkPreviewOpen(!bulkPreviewOpen)}>
                {bulkPreviewOpen ? "Hide Preview" : `Preview (${bulkEligibleEmployees.length} employees)`}
              </Button>
              <Button type="button" disabled={busy || bulkEligibleEmployees.length === 0} className="bg-[#008C83] text-white hover:bg-[#00756D]" onClick={handleBulkAllocate}>
                Confirm Bulk Allocation
              </Button>
            </div>
            {bulkPreviewOpen && (
              <div className="max-h-48 overflow-y-auto rounded-xl border bg-muted/20 p-3 text-xs space-y-1.5">
                {bulkEligibleEmployees.map((e) => (
                  <div key={e.profile_id} className="flex items-center justify-between">
                    <span>{e.full_name || e.email}</span>
                    <span className="text-muted-foreground">
                      Current: {Math.round((e.total_available_minutes / 60) * 10) / 10}h → +{bulkHours}h
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. EMPLOYEE BALANCES & HR MANUAL LEAVE */}
      {tab === "balances" && (
        <div className="space-y-5">
          <form onSubmit={handleManualLeave} className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-semibold text-foreground">HR Manual / Retrospective Leave Entry</h3>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <select value={manualProfileId} onChange={(e) => setManualProfileId(e.target.value)} className="rounded-xl border bg-background px-3 py-2 text-xs" required>
                {data.team_balances.map((e) => (
                  <option key={e.profile_id} value={e.profile_id}>{e.full_name || e.email}</option>
                ))}
              </select>
              <select value={manualTypeId} onChange={(e) => setManualTypeId(e.target.value)} className="rounded-xl border bg-background px-3 py-2 text-xs" required>
                {data.types.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <input type="date" value={manualFrom} onChange={(e) => setManualFrom(e.target.value)} className="rounded-xl border bg-background px-3 py-2 text-xs" required />
              <input type="date" value={manualTo} onChange={(e) => setManualTo(e.target.value)} className="rounded-xl border bg-background px-3 py-2 text-xs" required />
              <select value={manualMode} onChange={(e) => setManualMode(e.target.value as "full_day" | "half_day")} className="rounded-xl border bg-background px-3 py-2 text-xs">
                <option value="full_day">Full Day(s)</option>
                <option value="half_day">Half Day</option>
              </select>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <input
                type="text"
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                placeholder="Justification (reconciles any auto-marked absence)"
                className="flex-1 rounded-xl border bg-background px-3 py-2 text-xs"
                required
              />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={manualDeduct} onChange={(e) => setManualDeduct(e.target.checked)} />
                Deduct balance
              </label>
              <Button type="submit" size="sm" disabled={busy} className="bg-[#008C83] text-white hover:bg-[#00756D]">
                Record Leave
              </Button>
            </div>
          </form>

          <div className="rounded-2xl border bg-card shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-semibold">Employee</th>
                  <th className="px-4 py-3 font-semibold">Department</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 font-semibold">Policy Status</th>
                  <th className="px-4 py-3 font-semibold">Available</th>
                  <th className="px-4 py-3 font-semibold">Used ({data.year})</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.team_balances.map((row) => (
                  <tr key={row.profile_id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <EmployeeAvatar name={row.full_name || row.email || "Employee"} src={row.avatar_url} size="sm" />
                        <div>
                          <p className="font-semibold text-foreground">{row.full_name || "Unnamed"}</p>
                          <p className="text-[11px] text-muted-foreground">{row.designation || row.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{row.department_name || "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{row.employment_type || "full_time"}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={row.has_policy ? "active" : "pending"} />
                    </td>
                    <td className="px-4 py-3 font-semibold text-foreground">{formatLeaveDuration(row.total_available_minutes, dailyMinutes)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{formatLeaveDuration(row.total_used_minutes, dailyMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. CALENDAR */}
      {tab === "calendar" && (
        <div className="rounded-2xl border bg-card p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-semibold text-foreground">Organization Leave Calendar</h3>
          {data.requests.filter((r) => r.status === "approved").length === 0 ? (
            <p className="text-xs text-muted-foreground">No approved leave scheduled.</p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {data.requests
                .filter((r) => r.status === "approved")
                .map((r) => (
                  <div key={r.id} className="rounded-xl border p-3.5 text-xs space-y-1">
                    <p className="font-semibold text-foreground">{r.employee_name}</p>
                    <p className="text-[#008C83] font-medium">{r.leave_type_name}</p>
                    <p className="text-muted-foreground">{r.starts_on} → {r.ends_on} ({r.hours} h)</p>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* 6. LEAVE POLICIES & TYPES */}
      {tab === "policies" && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <form onSubmit={handleCreatePolicy} className="rounded-2xl border bg-card p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Create Leave Policy</h3>
              <input
                type="text"
                value={policyName}
                onChange={(e) => setPolicyName(e.target.value)}
                placeholder="e.g. Permanent Full-Time Policy 2026"
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                required
              />
              <div className="flex flex-wrap gap-2 text-xs">
                {["full_time", "part_time", "intern", "contractor", "remote"].map((et) => (
                  <label key={et} className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1">
                    <input
                      type="checkbox"
                      checked={policyEmpTypes.includes(et)}
                      onChange={(e) =>
                        setPolicyEmpTypes((prev) =>
                          e.target.checked ? [...prev, et] : prev.filter((x) => x !== et)
                        )
                      }
                    />
                    {et.replace("_", " ")}
                  </label>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={policyProration} onChange={(e) => setPolicyProration(e.target.checked)} />
                Enable joining-date proration
              </label>
              <Button type="submit" size="sm" disabled={busy} className="bg-[#008C83] text-white hover:bg-[#00756D]">
                Save Policy
              </Button>
            </form>

            <form onSubmit={handleAssignPolicy} className="rounded-2xl border bg-card p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Assign Policy to Employee</h3>
              <select value={assignProfileId} onChange={(e) => setAssignProfileId(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm" required>
                {data.team_balances.map((e) => (
                  <option key={e.profile_id} value={e.profile_id}>{e.full_name || e.email}</option>
                ))}
              </select>
              <select value={assignPolicyId} onChange={(e) => setAssignPolicyId(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm" required>
                {data.policies.length === 0 ? (
                  <option value="">Create a policy first</option>
                ) : (
                  data.policies.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} ({p.assigned_count} assigned)</option>
                  ))
                )}
              </select>
              <Button type="submit" size="sm" disabled={busy || data.policies.length === 0} className="bg-[#008C83] text-white hover:bg-[#00756D]">
                Assign Policy
              </Button>
            </form>
          </div>

          {/* Configurable Leave Types */}
          <form onSubmit={handleCreateLeaveType} className="rounded-2xl border bg-card p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Add Configurable Leave Category</h3>
            <div className="grid gap-3 sm:grid-cols-4">
              <input type="text" value={newTypeName} onChange={(e) => setNewTypeName(e.target.value)} placeholder="Name (e.g. Bereavement Leave)" className="rounded-xl border bg-background px-3 py-2 text-xs" required />
              <input type="text" value={newTypeCode} onChange={(e) => setNewTypeCode(e.target.value)} placeholder="Code (e.g. BL)" className="rounded-xl border bg-background px-3 py-2 text-xs" />
              <input type="number" value={newTypeDays} onChange={(e) => setNewTypeDays(e.target.value)} placeholder="Default Days/Yr" className="rounded-xl border bg-background px-3 py-2 text-xs" />
              <select value={newTypeWorkflow} onChange={(e) => setNewTypeWorkflow(e.target.value as typeof newTypeWorkflow)} className="rounded-xl border bg-background px-3 py-2 text-xs">
                <option value="manager_then_hr">Manager → HR</option>
                <option value="hr_only">HR Only</option>
                <option value="manager_only">Manager Only</option>
                <option value="auto">Auto Approve</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={newTypePaid} onChange={(e) => setNewTypePaid(e.target.checked)} /> Paid Leave</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={newTypeTracks} onChange={(e) => setNewTypeTracks(e.target.checked)} /> Track Balance</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={newTypeRequiresDoc} onChange={(e) => setNewTypeRequiresDoc(e.target.checked)} /> Require Supporting Doc</label>
              <Button type="submit" size="sm" disabled={busy} className="bg-[#008C83] text-white hover:bg-[#00756D]">Add Leave Type</Button>
            </div>
          </form>
        </div>
      )}

      {/* 7. REPORTS */}
      {tab === "reports" && (
        <div className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Leave Balance & Usage Report ({data.year})</h3>
            <ExportCsvButton
              filename={`leave-balances-${data.year}`}
              headers={["Employee", "Email", "Department", "Category", "Has Policy", "Available Minutes", "Used Minutes"]}
              rows={data.team_balances.map((r) => [
                r.full_name || "",
                r.email || "",
                r.department_name || "",
                r.employment_type || "",
                r.has_policy ? "Yes" : "No",
                r.total_available_minutes,
                r.total_used_minutes,
              ])}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Export auditable leave balances and approved consumption for payroll and compliance review.
          </p>
        </div>
      )}

      {/* 8. SETTINGS */}
      {tab === "settings" && (
        <div className="space-y-5">
          <div className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Settings size={16} className="text-[#008C83]" />
                  Default Leave Policy &amp; Automatic Allocation
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Active Leave Year: <strong>{data.year}</strong> · Default Daily Shift: <strong>{Math.round((dailyMinutes / 60) * 10) / 10} hours</strong> · Monthly renewal runs on the 1st at 12:00 AM Asia/Karachi.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {((data as any).default_policy?.id || data.policies[0]?.id) && (
                  <label className="inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold">
                    <input
                      type="checkbox"
                      defaultChecked={(data as any).default_policy?.auto_allocate_enabled ?? true}
                      onChange={async (e) => {
                        const polId = (data as any).default_policy?.id || data.policies[0]?.id;
                        const res = await toggleDefaultAutoAllocationAction({
                          orgId,
                          workspace,
                          policyId: polId,
                          enabled: e.target.checked,
                        });
                        if (!res.ok) setFeedback({ type: "err", text: res.error || "Failed to update setting." });
                        else {
                          setFeedback({ type: "ok", text: `Automatic allocation ${e.target.checked ? "enabled" : "paused"}.` });
                          router.refresh();
                        }
                      }}
                    />
                    Enable Automatic Allocation
                  </label>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    const res = await runLeaveAllocationNowAction({ orgId, workspace, dryRun: true });
                    setBusy(false);
                    if (!res.ok) setFeedback({ type: "err", text: res.error || "Preview failed." });
                    else setAllocPreview(res.result);
                  }}
                >
                  Preview Auto-Allocation
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  className="bg-[#008C83] text-white hover:bg-[#00756D]"
                  onClick={async () => {
                    setBusy(true);
                    const res = await runLeaveAllocationNowAction({ orgId, workspace, dryRun: false });
                    setBusy(false);
                    if (!res.ok) setFeedback({ type: "err", text: res.error || "Allocation run failed." });
                    else {
                      setAllocPreview(null);
                      const r = res.result as any;
                      setFeedback({
                        type: "ok",
                        text: `Processed ${r?.processed_employees ?? 0} employees: ${r?.allocations_created ?? 0} allocations created, ${r?.expired_allowances ?? 0} discretionary allowances expired.`,
                      });
                      router.refresh();
                    }
                  }}
                >
                  Run Leave Allocation Now
                </Button>
              </div>
            </div>

            {allocPreview && (
              <div className="rounded-xl border border-[#008C83]/30 bg-[#008C83]/5 p-4 text-xs space-y-2">
                <p className="font-semibold text-[#008C83]">
                  Dry-Run Preview ({allocPreview.as_of}): {allocPreview.processed_employees} eligible employees · {allocPreview.allocations_created} allocations pending · {allocPreview.expired_allowances} discretionary expirations
                </p>
                {Array.isArray(allocPreview.preview) && allocPreview.preview.length > 0 && (
                  <ul className="list-disc pl-5 space-y-0.5 text-muted-foreground">
                    {allocPreview.preview.slice(0, 8).map((item: any, idx: number) => (
                      <li key={idx}>
                        {item.employee}: {item.leave_type} ({Math.round((item.minutes / 60) * 10) / 10}h) [{item.period}]
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-muted/40 font-semibold uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5">Category</th>
                    <th className="px-3 py-2.5">Entitlement</th>
                    <th className="px-3 py-2.5">Payment</th>
                    <th className="px-3 py-2.5">Renewal</th>
                    <th className="px-3 py-2.5">Auto</th>
                    <th className="px-3 py-2.5">Expires Unused</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.types.filter((t) => t.is_active && !t.archived_at).map((t) => (
                    <tr key={t.id}>
                      <td className="px-3 py-2.5 font-medium text-foreground">
                        {t.name} {t.is_primary && <span className="ml-1 rounded bg-[#008C83]/10 px-1.5 py-0.5 text-[10px] text-[#008C83]">Primary</span>}
                      </td>
                      <td className="px-3 py-2.5">
                        {t.tracks_balance ? `${Math.round((t.annual_entitlement_minutes / 60) * 10) / 10}h` : "Approval-based"}
                      </td>
                      <td className="px-3 py-2.5">{t.is_paid ? "Paid" : "Unpaid"}</td>
                      <td className="px-3 py-2.5 capitalize">{t.renewal_frequency || "yearly"}</td>
                      <td className="px-3 py-2.5">{t.auto_allocate ? "Yes" : "Manual"}</td>
                      <td className="px-3 py-2.5">{t.expires_unused ? "Yes" : "Protected"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

