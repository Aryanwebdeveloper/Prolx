"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  Info,
  Plus,
  ShieldAlert,
  Sparkles,
  XCircle,
} from "lucide-react";
import { reviewLeaveRequestV2, submitLeaveRequestV2 } from "@/app/dashboard/workspaces/leave-actions";
import { EmptyState, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  calculateLeaveDurationPreview,
  formatLeaveDuration,
  type HalfDayPeriod,
  type LeaveDashboardPayload,
  type LeaveDurationMode,
} from "@/lib/prolx-os/leave";
import { cn } from "@/lib/utils";

type EmployeeLeaveTab = "overview" | "applications" | "history" | "calendar" | "policy";

export function LeaveEmployeeDashboard({
  orgId,
  data,
  workingDays = [1, 2, 3, 4, 5],
  dailyMinutes = 480,
}: {
  orgId: string;
  data: LeaveDashboardPayload;
  workingDays?: number[];
  dailyMinutes?: number;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<EmployeeLeaveTab>("overview");
  const [applyOpen, setApplyOpen] = useState(false);

  // Application form state
  const activeTypes = useMemo(() => data.types.filter((t) => t.is_active && !t.archived_at), [data.types]);
  const [leaveTypeId, setLeaveTypeId] = useState<string>(activeTypes[0]?.id || "");
  const [from, setFrom] = useState<string>(new Date().toISOString().slice(0, 10));
  const [to, setTo] = useState<string>(new Date().toISOString().slice(0, 10));
  const [mode, setMode] = useState<LeaveDurationMode>("full_day");
  const [halfPeriod, setHalfPeriod] = useState<HalfDayPeriod>("morning");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("13:00");
  const [reason, setReason] = useState("");
  const [handoverNotes, setHandoverNotes] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [isMedical, setIsMedical] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [showOtherTypes, setShowOtherTypes] = useState(false);

  const primaryCodes = new Set(["AL", "CL", "SL", "EL", "UL"]);
  const primaryBalances = useMemo(
    () => data.balances.filter((b) => b.is_primary ?? (b.code ? primaryCodes.has(b.code) : false)),
    [data.balances]
  );
  const otherBalances = useMemo(
    () => data.balances.filter((b) => !(b.is_primary ?? (b.code ? primaryCodes.has(b.code) : false))),
    [data.balances]
  );

  const selectedType = activeTypes.find((t) => t.id === leaveTypeId) || activeTypes[0];
  const selectedBalance = data.balances.find((b) => b.leave_type_id === selectedType?.id);
  const unpaidAlternative = activeTypes.find((t) => !t.is_paid);

  const preview = useMemo(
    () =>
      calculateLeaveDurationPreview({
        from,
        to,
        mode,
        startTime,
        endTime,
        workingDays,
        dailyMinutes,
        holidays: data.holidays,
      }),
    [from, to, mode, startTime, endTime, workingDays, dailyMinutes, data.holidays]
  );

  const availableMins = selectedBalance?.available_minutes ?? 0;
  const afterApprovalMins = availableMins - preview.requestedMinutes;
  const insufficientPaid =
    Boolean(selectedType?.tracks_balance && selectedType?.is_paid && !selectedType?.allow_negative_balance) &&
    preview.requestedMinutes > availableMins &&
    (selectedBalance?.ledger_entries_count ?? 0) > 0;

  const pendingRequests = data.requests.filter((r) =>
    ["pending", "manager_approved", "clarification_requested", "cancellation_requested"].includes(r.status)
  );
  const historicalRequests = data.requests.filter((r) =>
    ["approved", "rejected", "cancelled", "withdrawn"].includes(r.status)
  );
  const upcomingApproved = data.requests.filter(
    (r) => r.status === "approved" && r.ends_on >= new Date().toISOString().slice(0, 10)
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedType) return setFormError("Please select a leave type.");
    if (preview.error) return setFormError(preview.error);
    if (preview.requestedMinutes <= 0) {
      return setFormError("Selected dates contain no scheduled working hours.");
    }
    if (selectedType.requires_document && !attachmentUrl.trim()) {
      return setFormError("A supporting document link is required for this leave type.");
    }
    if (!reason.trim()) {
      return setFormError("Please provide a brief reason for your leave request.");
    }

    setFormError("");
    setSubmitting(true);
    try {
      const res = await submitLeaveRequestV2({
        orgId,
        leaveTypeId: selectedType.id,
        from,
        to,
        mode,
        halfPeriod,
        startTime: mode === "hourly" ? startTime : null,
        endTime: mode === "hourly" ? endTime : null,
        reason,
        attachmentUrl,
        handoverNotes,
        emergencyContact,
        isMedical,
      });
      if (!res.ok) {
        setFormError(res.error || "Unable to submit leave request.");
        return;
      }
      setApplyOpen(false);
      setReason("");
      setHandoverNotes("");
      setAttachmentUrl("");
      setFeedback({ type: "ok", text: "Leave request submitted and pending balance reserved." });
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmployeeAction = async (
    requestId: string,
    action: "withdraw" | "request_cancellation"
  ) => {
    setActionBusyId(requestId);
    setFeedback(null);
    try {
      const res = await reviewLeaveRequestV2({
        orgId,
        workspace: "staff",
        requestId,
        action,
      });
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error || "Action failed." });
      } else {
        setFeedback({
          type: "ok",
          text: action === "withdraw" ? "Leave request withdrawn and reservation released." : "Cancellation request sent to HR.",
        });
        router.refresh();
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const tabs: { id: EmployeeLeaveTab; label: string; badge?: number }[] = [
    { id: "overview", label: "My Leave Overview" },
    { id: "applications", label: "My Applications", badge: pendingRequests.length },
    { id: "history", label: "Leave History" },
    { id: "calendar", label: "Leave Calendar" },
    { id: "policy", label: "Leave Policy" },
  ];

  return (
    <div className="space-y-5">
      {/* Top Action Bar & Sub-navigation */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5 rounded-xl border bg-card p-1.5 shadow-sm">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                tab === t.id
                  ? "bg-[#008C83] text-white shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {t.label}
              {t.badge ? (
                <span className={cn("rounded-full px-1.5 py-0.5 text-[10px]", tab === t.id ? "bg-white/20 text-white" : "bg-muted text-foreground")}>
                  {t.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>

        <Button
          onClick={() => {
            setFormError("");
            setApplyOpen(true);
          }}
          className="bg-[#008C83] text-white hover:bg-[#00756D]"
        >
          <Plus size={15} className="mr-1.5" />
          Apply for Leave
        </Button>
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
          {feedback.type === "ok" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Missing Configuration State */}
      {!data.has_policy && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <ShieldAlert size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-semibold">Your leave entitlement has not been configured. Please contact HR.</p>
            <p className="mt-0.5 text-xs opacity-90">
              No active leave policy or annual leave allocation is currently assigned to your profile for {data.year}.
            </p>
          </div>
        </div>
      )}

      {/* TAB: OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-6">
          {/* Primary 5 Leave Balance Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(primaryBalances.length > 0 ? primaryBalances : data.balances).map((b) => {
              const totalGranted = b.allocated_minutes + b.accrued_minutes + b.carried_forward_minutes + b.additional_credits_minutes;
              const pct = totalGranted > 0 ? Math.min(100, Math.max(0, Math.round((b.available_minutes / totalGranted) * 100))) : 0;
              const unconfigured = b.tracks_balance && b.ledger_entries_count === 0 && !data.has_policy;
              const exhausted = b.tracks_balance && totalGranted > 0 && b.available_minutes <= 0;

              return (
                <div key={b.leave_type_id} className="rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: b.color || "#0D9488" }}
                      >
                        <CalendarDays size={17} />
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-foreground">{b.name}</h3>
                        <p className="text-[11px] text-muted-foreground">
                          <span className={b.is_paid ? "font-medium text-emerald-700 dark:text-emerald-400" : "font-medium text-amber-700 dark:text-amber-400"}>
                            {b.is_paid ? "Paid" : "Unpaid"}
                          </span>
                          {" · "}
                          {b.renewal_frequency ? `${b.renewal_frequency} renewal` : `Year ${data.year}`}
                        </p>
                      </div>
                    </div>
                    {b.code && (
                      <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground">
                        {b.code}
                      </span>
                    )}
                  </div>

                  {unconfigured ? (
                    <p className="mt-4 text-xs font-medium text-amber-600 dark:text-amber-400">
                      Not yet configured by HR
                    </p>
                  ) : !b.tracks_balance ? (
                    <p className="mt-4 text-sm font-medium text-muted-foreground">
                      Available on approved request
                    </p>
                  ) : (
                    <>
                      <div className="mt-4 flex items-baseline justify-between">
                        <span className="text-2xl font-bold text-foreground">
                          {formatLeaveDuration(b.available_minutes, dailyMinutes)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {b.next_renewal_date ? `Renews ${b.next_renewal_date}` : "available"}
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: b.color || "#0D9488" }}
                        />
                      </div>
                      {exhausted && (
                        <p className="mt-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          Balance exhausted for this period. Use Unpaid Leave if needed.
                        </p>
                      )}
                      <div className="mt-3 grid grid-cols-3 gap-2 border-t pt-2.5 text-[11px] text-muted-foreground">
                        <div>
                          <span className="block font-medium text-foreground">{Math.round((totalGranted / 60) * 10) / 10}h</span>
                          Allocated
                        </div>
                        <div>
                          <span className="block font-medium text-foreground">{Math.round((b.consumed_minutes / 60) * 10) / 10}h</span>
                          Used
                        </div>
                        <div>
                          <span className="block font-medium text-foreground">{Math.round((b.pending_reserved_minutes / 60) * 10) / 10}h</span>
                          Pending
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {otherBalances.length > 0 && (
            <div className="rounded-2xl border bg-card p-4 shadow-sm">
              <button
                type="button"
                onClick={() => setShowOtherTypes((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-semibold text-foreground"
              >
                <span>Other Leave Types ({otherBalances.length})</span>
                <span className="text-[#008C83]">{showOtherTypes ? "Hide" : "Show"}</span>
              </button>
              {showOtherTypes && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {otherBalances.map((b) => (
                    <div key={b.leave_type_id} className="rounded-xl border bg-muted/20 p-3.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-foreground">{b.name}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">{b.is_paid ? "Paid" : "Unpaid"}</span>
                      </div>
                      <p className="mt-1.5 text-sm font-bold text-foreground">
                        {b.tracks_balance ? formatLeaveDuration(b.available_minutes, dailyMinutes) : "Approval-based"}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Upcoming Leave & Holidays */}
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-foreground">Upcoming Approved Leave</h3>
              <div className="mt-3 space-y-2.5">
                {upcomingApproved.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No upcoming approved leave scheduled.</p>
                ) : (
                  upcomingApproved.slice(0, 5).map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded-xl border bg-muted/20 px-3.5 py-2.5">
                      <div>
                        <p className="text-sm font-medium text-foreground">{r.leave_type_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {r.starts_on} → {r.ends_on} · {r.hours} h
                        </p>
                      </div>
                      <StatusBadge status={r.status} />
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-foreground">Upcoming Company Holidays</h3>
              <div className="mt-3 space-y-2.5">
                {data.holidays.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No upcoming holidays configured.</p>
                ) : (
                  data.holidays.slice(0, 5).map((h) => (
                    <div key={h.id} className="flex items-center justify-between rounded-xl border bg-muted/20 px-3.5 py-2.5">
                      <div>
                        <p className="text-sm font-medium text-foreground">{h.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {h.starts_on}{h.ends_on !== h.starts_on ? ` → ${h.ends_on}` : ""}
                          {h.is_half_day ? " · Half Day" : ""}
                        </p>
                      </div>
                      <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 dark:bg-teal-950/50 dark:text-teal-300">
                        {h.holiday_type}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: MY APPLICATIONS & HISTORY */}
      {(tab === "applications" || tab === "history") && (
        <div className="rounded-2xl border bg-card shadow-sm">
          <div className="border-b px-5 py-4">
            <h3 className="text-sm font-semibold text-foreground">
              {tab === "applications" ? "Active & Pending Applications" : "Leave History"}
            </h3>
          </div>
          {(tab === "applications" ? pendingRequests : historicalRequests).length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={FileText}
                title={tab === "applications" ? "No pending applications" : "No historical leave records"}
                description="Your leave applications and their approval status will appear here."
              />
            </div>
          ) : (
            <div className="divide-y">
              {(tab === "applications" ? pendingRequests : historicalRequests).map((r) => (
                <div key={r.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: r.leave_type_color || "#0D9488" }} />
                      <span className="text-sm font-semibold text-foreground">{r.leave_type_name}</span>
                      <StatusBadge status={r.status} />
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                        {r.duration_mode.replace("_", " ")}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {r.starts_on} → {r.ends_on} · {formatLeaveDuration(r.requested_minutes, dailyMinutes)}
                      {r.excluded_days_count > 0 ? ` · ${r.excluded_days_count} off/holiday day(s) excluded` : ""}
                    </p>
                    {r.reason && <p className="text-xs text-foreground/80">Reason: {r.reason}</p>}
                    {r.clarification_note && (
                      <p className="text-xs font-medium text-amber-600">HR Note: {r.clarification_note}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {["pending", "manager_approved", "clarification_requested"].includes(r.status) && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actionBusyId === r.id}
                        onClick={() => handleEmployeeAction(r.id, "withdraw")}
                      >
                        <XCircle size={13} className="mr-1" />
                        Withdraw
                      </Button>
                    )}
                    {r.status === "approved" && r.starts_on >= new Date().toISOString().slice(0, 10) && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actionBusyId === r.id}
                        onClick={() => handleEmployeeAction(r.id, "request_cancellation")}
                      >
                        Request Cancellation
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: CALENDAR */}
      {tab === "calendar" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Calendar size={16} className="text-[#008C83]" />
              My Leave Schedule ({data.year})
            </h3>
            <div className="mt-3 space-y-2">
              {data.requests.filter((r) => ["approved", "pending", "manager_approved"].includes(r.status)).length === 0 ? (
                <p className="text-xs text-muted-foreground">No scheduled leave dates.</p>
              ) : (
                data.requests
                  .filter((r) => ["approved", "pending", "manager_approved"].includes(r.status))
                  .map((r) => (
                    <div key={r.id} className="flex items-center justify-between rounded-xl border p-3">
                      <div>
                        <p className="text-sm font-medium text-foreground">{r.leave_type_name}</p>
                        <p className="text-xs text-muted-foreground">{r.starts_on} to {r.ends_on} ({r.hours} h)</p>
                      </div>
                      <StatusBadge status={r.status} />
                    </div>
                  ))
              )}
            </div>
          </div>
          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Sparkles size={16} className="text-[#008C83]" />
              Holidays & Non-Working Days
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Weekly working days: {workingDays.map((d) => ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d]).join(", ")} · {Math.round((dailyMinutes / 60) * 10) / 10} h/day
            </p>
            <div className="mt-3 space-y-2">
              {data.holidays.map((h) => (
                <div key={h.id} className="flex items-center justify-between rounded-xl border p-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">{h.title}</p>
                    <p className="text-xs text-muted-foreground">{h.starts_on} → {h.ends_on}</p>
                  </div>
                  <span className="text-xs font-medium text-[#008C83]">{h.is_half_day ? "Half-Day" : "Full Holiday"}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: POLICY */}
      {tab === "policy" && (
        <div className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h3 className="text-base font-semibold text-foreground">
                {data.active_policy ? data.active_policy.name : "Leave Policy Information"}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {data.active_policy
                  ? `Effective from ${data.active_policy.effective_from} · Version ${data.active_policy.version_number ?? 1} · Proration ${data.active_policy.proration_enabled ? "Enabled" : "Disabled"}`
                  : "Your leave entitlement has not been configured. Please contact HR."}
              </p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {activeTypes.map((t) => (
              <div key={t.id} className="rounded-xl border p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between font-semibold text-foreground">
                  <span>{t.name}</span>
                  <span>{t.is_paid ? "Paid" : "Unpaid"}</span>
                </div>
                {t.description && <p className="text-muted-foreground">{t.description}</p>}
                <p className="text-muted-foreground">
                  Half-day: {t.allow_half_day ? "Yes" : "No"} · Hourly: {t.allow_hourly ? "Yes" : "No"} · Doc required: {t.requires_document ? "Yes" : "No"}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* GUIDED LEAVE APPLICATION DIALOG */}
      <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Apply for Leave</DialogTitle>
            <DialogDescription>
              Duration is calculated automatically from your assigned work schedule and company holidays.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">Leave Type</label>
              <select
                value={leaveTypeId}
                onChange={(e) => setLeaveTypeId(e.target.value)}
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                required
              >
                {activeTypes.map((t) => {
                  const bal = data.balances.find((b) => b.leave_type_id === t.id);
                  return (
                    <option key={t.id} value={t.id}>
                      {t.name} {t.tracks_balance ? `(${formatLeaveDuration(bal?.available_minutes ?? 0, dailyMinutes)} avail)` : "(No cap)"}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(["full_day", "half_day", "hourly"] as LeaveDurationMode[]).map((m) => {
                const disabled =
                  (m === "half_day" && selectedType && !selectedType.allow_half_day) ||
                  (m === "hourly" && selectedType && !selectedType.allow_hourly);
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setMode(m);
                      if (m !== "full_day") setTo(from);
                    }}
                    className={cn(
                      "rounded-xl border px-3 py-2 text-xs font-semibold transition-colors",
                      mode === m
                        ? "border-[#008C83] bg-[#008C83]/10 text-[#008C83]"
                        : "bg-card text-muted-foreground hover:bg-muted",
                      disabled && "cursor-not-allowed opacity-40"
                    )}
                  >
                    {m === "full_day" ? "Full Day(s)" : m === "half_day" ? "Half Day" : "Hourly"}
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Start Date</label>
                <input
                  type="date"
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    if (mode !== "full_day" || to < e.target.value) setTo(e.target.value);
                  }}
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">End Date</label>
                <input
                  type="date"
                  value={mode === "full_day" ? to : from}
                  min={from}
                  disabled={mode !== "full_day"}
                  onChange={(e) => setTo(e.target.value)}
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm disabled:opacity-60"
                  required
                />
              </div>
            </div>

            {mode === "half_day" && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Half-Day Period</label>
                <select
                  value={halfPeriod}
                  onChange={(e) => setHalfPeriod(e.target.value as HalfDayPeriod)}
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                >
                  <option value="morning">Morning (First Half)</option>
                  <option value="afternoon">Afternoon (Second Half)</option>
                </select>
              </div>
            )}

            {mode === "hourly" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">Start Time</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-foreground">End Time</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                    required
                  />
                </div>
              </div>
            )}

            {/* Automatic Calculation Summary */}
            <div className="rounded-xl border bg-muted/30 p-3.5 text-xs space-y-2">
              <div className="flex items-center justify-between font-semibold text-foreground">
                <span className="flex items-center gap-1.5">
                  <Clock size={14} className="text-[#008C83]" />
                  Automatic Duration Summary
                </span>
                <span className="text-[#008C83]">{preview.requestedHours} hours ({preview.workingDays} working days)</span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-muted-foreground sm:grid-cols-3">
                <span>Calendar days: <strong className="text-foreground">{preview.calendarDays}</strong></span>
                <span>Weekly days off: <strong className="text-foreground">{preview.excludedWeekendDays}</strong></span>
                <span>Holidays excluded: <strong className="text-foreground">{preview.excludedHolidayDays}</strong></span>
                {selectedType?.tracks_balance && (
                  <>
                    <span>Current balance: <strong className="text-foreground">{Math.round((availableMins / 60) * 100) / 100} h</strong></span>
                    <span>After approval: <strong className={cn(afterApprovalMins < 0 ? "text-rose-600" : "text-foreground")}>{Math.round((afterApprovalMins / 60) * 100) / 100} h</strong></span>
                  </>
                )}
                <span>Workflow: <strong className="text-foreground">{selectedType?.approval_workflow.replace(/_/g, " ") || "HR review"}</strong></span>
              </div>
              {preview.error && <p className="font-medium text-rose-600">{preview.error}</p>}
            </div>

            {insufficientPaid && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                <p className="font-semibold">Insufficient paid leave balance.</p>
                <p className="mt-1">
                  You have {Math.round((availableMins / 60) * 100) / 100} h available, but this request requires {preview.requestedHours} h.
                  {unpaidAlternative ? " You may switch to Unpaid Leave or contact HR for an entitlement allocation." : " Please contact HR."}
                </p>
                {unpaidAlternative && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => setLeaveTypeId(unpaidAlternative.id)}
                  >
                    Switch to {unpaidAlternative.name}
                  </Button>
                )}
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">Reason</label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Brief reason for leave..."
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">
                  Supporting Document URL {selectedType?.requires_document ? "(Required)" : "(Optional)"}
                </label>
                <input
                  type="url"
                  value={attachmentUrl}
                  onChange={(e) => setAttachmentUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-foreground">Emergency Contact (Optional)</label>
                <input
                  type="text"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  placeholder="Name & phone"
                  className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-foreground">Handover Notes (Optional)</label>
              <input
                type="text"
                value={handoverNotes}
                onChange={(e) => setHandoverNotes(e.target.value)}
                placeholder="Tasks covered or colleague point of contact"
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={isMedical}
                onChange={(e) => setIsMedical(e.target.checked)}
                className="rounded border"
              />
              <span>Mark reason & attachment as confidential medical information (restricted to HR only)</span>
            </label>

            {formError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                <Info size={14} />
                {formError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setApplyOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !!preview.error} className="bg-[#008C83] text-white hover:bg-[#00756D]">
                {submitting ? "Submitting..." : "Submit Leave Request"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

