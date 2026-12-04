"use client";

import { useActionState, useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  Eye,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import { createClient } from "../../../supabase/client";
import { mutateWorkspace, type MutationState } from "@/app/dashboard/workspaces/actions";
import { ExportCsvButton } from "@/components/prolx-os/export-csv-button";
import { StatusBadge } from "@/components/prolx-os/ui-primitives";
import { formatLocationDisplay } from "@/lib/prolx-os/geofence";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export type LiveAttendanceStats = {
  active_employees: number;
  checked_in: number;
  inside_office: number;
  outside_office: number;
  on_break: number;
  location_unverified: number;
  approved_remote: number;
  approved_outdoor: number;
  not_checked_in: number;
  checked_out: number;
  approved_leave: number;
  absent: number;
};

export type LiveEmployeeRow = {
  profile_id: string;
  full_name: string;
  avatar_url: string | null;
  department_id: string | null;
  department_name: string;
  assigned_office?: string | null;
  verified_work_location?: string | null;
  nearest_office_name?: string | null;
  last_confirmed_location?: string | null;
  location_confidence?: string | null;
  last_distance_m?: number | null;
  last_accuracy_m?: number | null;
  attendance_id: string | null;
  presence_bucket: string;
  on_break: boolean;
  full_day_leave?: boolean;
  partial_day_leave?: boolean;
  approved_leave_hours?: number;
  location_state: string | null;
  work_location_name: string | null;
  check_in: string | null;
  check_out: string | null;
  checkout_reason?: string | null;
  latest_exit_at: string | null;
  latest_reentry_at: string | null;
  last_verified_at: string | null;
  last_heartbeat_at?: string | null;
  verified_work_minutes: number;
  outside_office_minutes: number;
  break_minutes: number;
  unverified_minutes: number;
  approved_external_minutes: number;
  span_minutes?: number;
  active_session_minutes?: number;
  inactive_gap_minutes?: number;
  total_elapsed_minutes?: number;
  potential_overtime_minutes: number;
  approved_overtime_minutes: number;
};

export type LiveAttendancePayload = {
  date: string;
  stats: LiveAttendanceStats;
  employees: LiveEmployeeRow[];
};

type DrawerTimeline = {
  date: string;
  attendance: Record<string, unknown> | null;
  intervals: Array<{
    id: string;
    interval_category: string;
    started_at: string;
    ended_at: string | null;
    duration_seconds: number | null;
    verification_state: string;
    work_location_name: string | null;
    source: string;
    evidence_confidence: string;
    correction_status: string;
    correction_reason: string | null;
  }>;
  breaks: Array<{
    id: string;
    break_type: string;
    started_at: string;
    ended_at: string | null;
    is_paid: boolean;
  }>;
  events: Array<{
    id: string;
    event_type: string;
    effective_at: string;
    work_location_name: string | null;
    nearest_office_name?: string | null;
    location_state?: string | null;
    source: string;
    distance_m: number | null;
    accuracy_m: number | null;
  }>;
};

const initialState: MutationState = {};

function fmtPkt(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function fmtMins(mins: number) {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

const BUCKET_BADGE: Record<string, { label: string; status: string }> = {
  inside_office: { label: "Verified Inside Office", status: "present" },
  outside_office: { label: "Confirmed Outside Office", status: "pending" },
  location_unverified: { label: "Location Unverified", status: "late" },
  approved_remote: { label: "Approved Remote Work", status: "present" },
  approved_outdoor: { label: "Approved Outdoor Work", status: "present" },
  not_checked_in: { label: "Not Checked In", status: "idle" },
  checked_out: { label: "Shift Completed", status: "checked_out" },
  approved_leave: { label: "Full-Day Approved Leave", status: "pending" },
  absent: { label: "Absent", status: "absent" },
};

export function HrLiveAttendanceBoard({
  grant,
  initialData,
  departments,
}: {
  grant: WorkspaceGrant;
  initialData: LiveAttendancePayload;
  departments: Array<{ id: string; name: string }>;
}) {
  const [data, setData] = useState<LiveAttendancePayload>(initialData);
  const [date, setDate] = useState(initialData.date);
  const [departmentId, setDepartmentId] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  // Detail drawer state
  const [selectedEmp, setSelectedEmp] = useState<LiveEmployeeRow | null>(null);
  const [drawerData, setDrawerData] = useState<DrawerTimeline | null>(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [reconcileState, reconcileAction, reconcilePending] = useActionState(mutateWorkspace, initialState);
  const [otState, otAction, otPending] = useActionState(mutateWorkspace, initialState);

  const canModify = grant.workspace === "hr" || grant.workspace === "executive";

  const refreshLive = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        org: grant.organization_id,
        workspace: grant.workspace,
        date,
      });
      if (departmentId) qs.set("departmentId", departmentId);
      if (search.trim()) qs.set("search", search.trim());
      const res = await fetch(`/api/attendance/live?${qs.toString()}`);
      if (res.ok) {
        setData((await res.json()) as LiveAttendancePayload);
      }
    } finally {
      setLoading(false);
    }
  }, [grant.organization_id, grant.workspace, date, departmentId, search]);

  useEffect(() => {
    void refreshLive();
  }, [refreshLive]);

  // Authenticated Supabase Realtime subscription for incremental updates
  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(`prolx-live-att-${grant.organization_id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attendance" },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            void refreshLive();
          }, 1200);
        }
      )
      .subscribe();

    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [grant.organization_id, refreshLive]);

  const openTimelineDrawer = useCallback(
    async (emp: LiveEmployeeRow) => {
      setSelectedEmp(emp);
      setDrawerLoading(true);
      try {
        const qs = new URLSearchParams({
          org: grant.organization_id,
          workspace: grant.workspace,
          profileId: emp.profile_id,
          date,
        });
        const res = await fetch(`/api/attendance/timeline?${qs.toString()}`);
        if (res.ok) {
          setDrawerData((await res.json()) as DrawerTimeline);
        }
      } finally {
        setDrawerLoading(false);
      }
    },
    [grant.organization_id, grant.workspace, date]
  );

  useEffect(() => {
    if ((reconcileState.success || otState.success) && selectedEmp) {
      void openTimelineDrawer(selectedEmp);
      void refreshLive();
    }
  }, [reconcileState.success, otState.success, selectedEmp, openTimelineDrawer, refreshLive]);

  const s = data.stats;

  return (
    <div className="space-y-4">
      {/* Live Workforce Presence Summary */}
      <section className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Activity size={18} className="text-[#008C83]" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-foreground">Live Workforce Presence Monitor</h2>
              <p className="text-xs text-muted-foreground">
                Real-time attendance status for {date} (Asia/Karachi). Mutually exclusive presence buckets.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-8 w-auto text-xs"
              aria-label="Monitoring date"
            />
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="h-8 rounded-md border bg-background px-2 text-xs"
              aria-label="Filter by department"
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee..."
                className="h-8 w-44 pl-7 text-xs"
              />
            </div>
            <Button type="button" size="sm" variant="outline" onClick={refreshLive} disabled={loading} className="h-8 text-xs">
              <RefreshCw size={12} className={`mr-1 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              Refresh
            </Button>
            {data.employees.length > 0 && (
              <ExportCsvButton
                filename={`prolx-attendance-${date}.csv`}
                headers={[
                  "Employee",
                  "Department",
                  "Status",
                  "Location",
                  "Assigned Office",
                  "Verified Location",
                  "Nearest Office",
                  "First Check-in",
                  "Final Checkout",
                  "Active Session (m)",
                  "Daily Span (m)",
                  "Inactive Gap (m)",
                  "Verified Work (m)",
                  "Outside Office (m)",
                  "Breaks (m)",
                  "Unverified (m)",
                ]}
                rows={data.employees.map((e) => [
                  e.full_name,
                  e.department_name,
                  BUCKET_BADGE[e.presence_bucket]?.label ?? e.presence_bucket,
                  e.work_location_name ?? "",
                  e.assigned_office ?? "",
                  e.verified_work_location ?? "",
                  e.nearest_office_name ?? "",
                  e.check_in ?? "",
                  e.check_out ?? "",
                  e.active_session_minutes ?? 0,
                  e.span_minutes ?? 0,
                  e.inactive_gap_minutes ?? 0,
                  e.verified_work_minutes,
                  e.outside_office_minutes,
                  e.break_minutes,
                  e.unverified_minutes,
                ])}
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          <div className="rounded-xl border bg-muted/30 p-3">
            <p className="text-[11px] text-muted-foreground">Active Eligible</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums">{s.active_employees}</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-900 dark:bg-emerald-950/20">
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Verified Inside Office</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{s.inside_office}</p>
          </div>
          <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-3 dark:border-orange-900 dark:bg-orange-950/20">
            <p className="text-[11px] text-orange-700 dark:text-orange-300">Confirmed Outside</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-orange-700 dark:text-orange-300">{s.outside_office}</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900 dark:bg-amber-950/20">
            <p className="text-[11px] text-amber-700 dark:text-amber-300">Location Unverified</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums text-amber-700 dark:text-amber-300">{s.location_unverified}</p>
          </div>
          <div className="rounded-xl border bg-muted/30 p-3">
            <p className="text-[11px] text-muted-foreground">Remote / Outdoor</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums">{s.approved_remote + s.approved_outdoor}</p>
          </div>
          <div className="rounded-xl border bg-muted/30 p-3">
            <p className="text-[11px] text-muted-foreground">On Break / Completed</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums">{s.on_break} / {s.checked_out}</p>
          </div>
          <div className="rounded-xl border bg-muted/30 p-3">
            <p className="text-[11px] text-muted-foreground">Leave / Absent / Idle</p>
            <p className="mt-0.5 text-xl font-bold tabular-nums">
              {s.approved_leave} / {s.absent} / {s.not_checked_in}
            </p>
          </div>
        </div>

        {/* Live Employee Table */}
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">Employee</th>
                <th className="px-3 py-2.5 font-medium">Department</th>
                <th className="px-3 py-2.5 font-medium">State</th>
                <th className="px-3 py-2.5 font-medium">Location</th>
                <th className="px-3 py-2.5 font-medium">First In</th>
                <th className="px-3 py-2.5 font-medium">Last Exit / Re-entry</th>
                <th className="px-3 py-2.5 font-medium">Verified Work</th>
                <th className="px-3 py-2.5 font-medium">Outside / Break / Unver.</th>
                <th className="px-3 py-2.5 font-medium">Last Verified</th>
                <th className="px-3 py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.employees.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-3 py-6 text-center text-muted-foreground">
                    No matching employees found.
                  </td>
                </tr>
              ) : (
                data.employees.map((emp) => {
                  const badge = BUCKET_BADGE[emp.presence_bucket] ?? { label: emp.presence_bucket, status: "idle" };
                  return (
                    <tr key={emp.profile_id} className="hover:bg-muted/20">
                      <td className="px-3 py-2.5 font-medium text-foreground">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#008C83]/15 text-[10px] font-semibold text-[#008C83]">
                            {emp.full_name.slice(0, 2).toUpperCase()}
                          </span>
                          <span>{emp.full_name}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">{emp.department_name}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <StatusBadge status={badge.status} label={badge.label} />
                          {emp.on_break && <StatusBadge status="pending" label="On Break" />}
                          {emp.partial_day_leave && (
                            <StatusBadge status="pending" label={`Partial Leave (${emp.approved_leave_hours}h)`} />
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">
                        <div>
                          {emp.presence_bucket === "checked_out" && emp.work_location_name
                            ? `Last: ${emp.last_confirmed_location ?? emp.work_location_name}`
                            : (emp.work_location_name ?? "—")}
                        </div>
                        {emp.assigned_office && emp.verified_work_location !== emp.assigned_office && (
                          <div className="text-[10px] text-muted-foreground/80">
                            Assigned: {emp.assigned_office}
                            {emp.last_distance_m != null ? ` (${emp.last_distance_m.toLocaleString()}m)` : ""}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono">{fmtPkt(emp.check_in)}</td>
                      <td className="px-3 py-2.5 font-mono text-muted-foreground">
                        {fmtPkt(emp.latest_exit_at)} / {fmtPkt(emp.latest_reentry_at)}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-emerald-700 dark:text-emerald-400">
                        {fmtMins(emp.verified_work_minutes)}
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">
                        {fmtMins(emp.outside_office_minutes)} / {fmtMins(emp.break_minutes)} / {fmtMins(emp.unverified_minutes)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-muted-foreground">{fmtPkt(emp.last_verified_at)}</td>
                      <td className="px-3 py-2.5 text-right">
                        <Button type="button" size="sm" variant="ghost" onClick={() => openTimelineDrawer(emp)} className="h-7 px-2 text-xs">
                          <Eye size={13} className="mr-1" aria-hidden="true" />
                          View Timeline
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Employee Attendance Detail & Reconciliation Drawer */}
      <Sheet open={Boolean(selectedEmp)} onOpenChange={(open) => !open && setSelectedEmp(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Users size={18} className="text-[#008C83]" aria-hidden="true" />
              {selectedEmp?.full_name ?? "Employee"} · Attendance Detail
            </SheetTitle>
            <SheetDescription>
              {selectedEmp?.department_name} · {date} (Asia/Karachi)
            </SheetDescription>
          </SheetHeader>

          {drawerLoading && <p className="mt-6 text-xs text-muted-foreground">Loading timeline...</p>}

          {!drawerLoading && drawerData && (
            <div className="mt-5 space-y-5 text-xs">
              {selectedEmp && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2 rounded-xl border bg-muted/30 p-3 sm:grid-cols-4">
                    <div>
                      <p className="text-muted-foreground">Verified Work</p>
                      <p className="font-semibold text-emerald-700 dark:text-emerald-400">{fmtMins(selectedEmp.verified_work_minutes)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Outside Office</p>
                      <p className="font-semibold">{fmtMins(selectedEmp.outside_office_minutes)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Breaks</p>
                      <p className="font-semibold">{fmtMins(selectedEmp.break_minutes)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Unverified</p>
                      <p className="font-semibold text-amber-700 dark:text-amber-400">{fmtMins(selectedEmp.unverified_minutes)}</p>
                    </div>
                  </div>
                  {(selectedEmp.checkout_reason || selectedEmp.active_session_minutes != null || selectedEmp.total_elapsed_minutes != null) && (
                    <div className="space-y-1 text-muted-foreground">
                      <p>
                        Active Sessions: <strong>{fmtMins(selectedEmp.active_session_minutes ?? selectedEmp.total_elapsed_minutes ?? 0)}</strong>
                        {selectedEmp.span_minutes != null ? ` · Daily Span (first-in to last-out): ${fmtMins(selectedEmp.span_minutes)}` : ""}
                        {(selectedEmp.inactive_gap_minutes ?? 0) > 0 ? ` · Inactive Gaps: ${fmtMins(selectedEmp.inactive_gap_minutes ?? 0)}` : ""}
                      </p>
                      <p>
                        Assigned Office: <strong>{selectedEmp.assigned_office ?? "—"}</strong>
                        {" · "}
                        {selectedEmp.presence_bucket === "checked_out" ? "Last Verified: " : "Verified Location: "}
                        <strong>{selectedEmp.last_confirmed_location ?? selectedEmp.verified_work_location ?? "None"}</strong>
                        {selectedEmp.nearest_office_name ? ` · Nearest: ${selectedEmp.nearest_office_name}` : ""}
                        {selectedEmp.last_distance_m != null ? ` (${selectedEmp.last_distance_m.toLocaleString()}m ±${selectedEmp.last_accuracy_m ?? "?"}m)` : ""}
                      </p>
                      {(selectedEmp.checkout_reason || selectedEmp.partial_day_leave) && (
                        <p>
                          {selectedEmp.checkout_reason ? `Checkout reason: ${selectedEmp.checkout_reason}` : ""}
                          {selectedEmp.checkout_reason && selectedEmp.partial_day_leave ? " · " : ""}
                          {selectedEmp.partial_day_leave ? `Partial-day leave: ${selectedEmp.approved_leave_hours}h` : ""}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Intervals with HR Reconciliation */}
              <div className="space-y-2">
                <h3 className="font-semibold uppercase tracking-wider text-muted-foreground">Attendance Intervals</h3>
                {drawerData.intervals.length === 0 ? (
                  <p className="text-muted-foreground">No intervals recorded for this date.</p>
                ) : (
                  drawerData.intervals.map((inv) => (
                    <div key={inv.id} className="rounded-xl border p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{inv.interval_category.replaceAll("_", " ")}</span>
                        <span className="font-mono text-muted-foreground">
                          {fmtPkt(inv.started_at)} → {inv.ended_at ? fmtPkt(inv.ended_at) : "Ongoing"}
                        </span>
                      </div>
                      <p className="text-muted-foreground">
                        Source: {inv.source} · Confidence: {inv.evidence_confidence}
                        {inv.correction_reason ? ` · Reason: ${inv.correction_reason}` : ""}
                      </p>

                      {canModify && (inv.interval_category === "unverified" || inv.interval_category === "outside_office") && (
                        <form action={reconcileAction} className="flex flex-wrap items-center gap-2 border-t pt-2">
                          <input type="hidden" name="org" value={grant.organization_id} />
                          <input type="hidden" name="workspace" value={grant.workspace} />
                          <input type="hidden" name="intent" value="hr-reconcile-interval" />
                          <input type="hidden" name="id" value={inv.id} />
                          <select name="category" className="h-7 rounded border bg-background px-2 text-xs" defaultValue="office_presence">
                            <option value="office_presence">Verify as Office Presence</option>
                            <option value="remote_work">Approve Remote Work</option>
                            <option value="outdoor_duty">Approve Outdoor Duty</option>
                            <option value="outside_office">Confirm Outside Office</option>
                          </select>
                          <Input name="reason" required minLength={5} placeholder="HR justification (min 5 chars)" className="h-7 flex-1 text-xs" />
                          <Button type="submit" size="sm" disabled={reconcilePending} className="h-7 bg-[#008C83] text-white text-xs">
                            Resolve
                          </Button>
                        </form>
                      )}
                    </div>
                  ))
                )}
                {reconcileState.error && <p role="alert" className="text-destructive">{reconcileState.error}</p>}
                {reconcileState.success && (
                  <p role="status" className="flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 size={13} /> Interval reconciled.
                  </p>
                )}
              </div>

              {/* Overtime Approval */}
              {canModify && selectedEmp?.attendance_id && selectedEmp.potential_overtime_minutes > 0 && (
                <div className="rounded-xl border p-3 space-y-2">
                  <h3 className="font-semibold flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-[#008C83]" />
                    Approve Potential Overtime ({fmtMins(selectedEmp.potential_overtime_minutes)})
                  </h3>
                  <form action={otAction} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="org" value={grant.organization_id} />
                    <input type="hidden" name="workspace" value={grant.workspace} />
                    <input type="hidden" name="intent" value="hr-approve-overtime" />
                    <input type="hidden" name="id" value={selectedEmp.attendance_id} />
                    <Input
                      name="approvedMinutes"
                      type="number"
                      min={0}
                      max={720}
                      defaultValue={selectedEmp.potential_overtime_minutes}
                      className="h-8 w-24 text-xs"
                    />
                    <Input name="reason" required minLength={5} placeholder="Approval reason..." className="h-8 flex-1 text-xs" />
                    <Button type="submit" size="sm" disabled={otPending} className="h-8 bg-[#008C83] text-white text-xs">
                      Approve OT
                    </Button>
                  </form>
                  {otState.error && <p role="alert" className="text-destructive">{otState.error}</p>}
                  {otState.success && <p role="status" className="text-emerald-700">Overtime approved.</p>}
                </div>
              )}

              {/* Chronological Events */}
              <div className="space-y-2">
                <h3 className="font-semibold uppercase tracking-wider text-muted-foreground">Event Log</h3>
                {drawerData.events.map((ev) => {
                  const evLoc = formatLocationDisplay({
                    locationState: ev.location_state,
                    verifiedLocationName: ev.work_location_name,
                  });
                  return (
                    <div key={ev.id} className="flex items-center justify-between rounded-lg border px-3 py-2">
                      <div>
                        <span className="font-medium">{ev.event_type.replaceAll("_", " ")}</span>
                        <span className="text-muted-foreground"> · {evLoc}</span>
                        {!ev.work_location_name && ev.nearest_office_name && (
                          <span className="text-muted-foreground"> (nearest: {ev.nearest_office_name})</span>
                        )}
                        {ev.distance_m != null && (
                          <span className="text-muted-foreground"> · {ev.distance_m.toLocaleString()}m (±{ev.accuracy_m ?? "?"}m)</span>
                        )}
                      </div>
                      <span className="font-mono text-muted-foreground">{fmtPkt(ev.effective_at)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

