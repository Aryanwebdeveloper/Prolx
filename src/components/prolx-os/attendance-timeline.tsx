"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Coffee,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  ShieldCheck,
  WifiOff,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/prolx-os/ui-primitives";
import { formatLocationDisplay } from "@/lib/prolx-os/geofence";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

type TimelineInterval = {
  id: string;
  interval_category: string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  verification_state: string;
  work_location_name: string | null;
  nearest_office_name?: string | null;
  source: string;
  evidence_confidence: string;
  correction_status?: string;
  correction_reason?: string | null;
};

type TimelineEvent = {
  id: string;
  event_type: string;
  occurred_at: string;
  effective_at: string;
  confirmed_at: string | null;
  work_location_name: string | null;
  nearest_office_name?: string | null;
  source: string;
  location_state: string | null;
  evidence_confidence: string | null;
  distance_m: number | null;
  accuracy_m: number | null;
};

type TimelinePayload = {
  date: string;
  attendance: {
    id: string;
    check_in: string | null;
    check_out: string | null;
    status: string;
    verified_work_minutes: number;
    office_presence_minutes: number;
    outside_office_minutes: number;
    break_minutes: number;
    unverified_minutes: number;
    approved_external_minutes: number;
    potential_overtime_minutes: number;
    approved_overtime_minutes: number;
  } | null;
  intervals: TimelineInterval[];
  breaks: Array<{
    id: string;
    break_type: string;
    started_at: string;
    ended_at: string | null;
    is_paid: boolean;
  }>;
  events: TimelineEvent[];
};

function fmtPkt(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function fmtDur(seconds: number | null | undefined) {
  if (seconds == null || seconds < 0) return "Active";
  const m = Math.floor(seconds / 60);
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return h > 0 ? `${h}h ${rem}m` : `${rem}m`;
}

const EVENT_LABELS: Record<string, { label: string; icon: typeof LogIn; tone: string }> = {
  check_in: { label: "Check-in", icon: LogIn, tone: "text-emerald-600" },
  auto_check_in: { label: "Automatic Check-in", icon: LogIn, tone: "text-emerald-600" },
  office_exit: { label: "Confirmed Office Exit", icon: LogOut, tone: "text-amber-600" },
  office_reentry: { label: "Confirmed Office Re-entry", icon: MapPin, tone: "text-emerald-600" },
  start_break: { label: "Break Started", icon: Coffee, tone: "text-blue-600" },
  end_break: { label: "Break Ended", icon: CheckCircle2, tone: "text-emerald-600" },
  location_unverified: { label: "Location Verification Interrupted", icon: WifiOff, tone: "text-amber-600" },
  location_recovered: { label: "Location Verification Recovered", icon: ShieldCheck, tone: "text-emerald-600" },
  hr_correction: { label: "HR Correction", icon: AlertTriangle, tone: "text-purple-600" },
  check_out: { label: "Final Checkout", icon: LogOut, tone: "text-slate-600" },
};

const INTERVAL_LABELS: Record<string, string> = {
  office_presence: "Inside Office",
  outside_office: "Outside Office",
  unverified: "Unverified / Stale GPS",
  remote_work: "Approved Remote Work",
  outdoor_duty: "Approved Outdoor Duty",
};

export function AttendanceTimeline({
  grant,
  profileId,
  initialDate,
}: {
  grant: WorkspaceGrant;
  profileId?: string;
  initialDate?: string;
}) {
  const [date, setDate] = useState(
    () => initialDate ?? new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Karachi" })
  );
  const [data, setData] = useState<TimelinePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTimeline = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        org: grant.organization_id,
        workspace: grant.workspace,
        date,
      });
      if (profileId) qs.set("profileId", profileId);
      const res = await fetch(`/api/attendance/timeline?${qs.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? "Could not load attendance timeline.");
      } else {
        setData((await res.json()) as TimelinePayload);
      }
    } catch {
      setError("Network error loading timeline.");
    } finally {
      setLoading(false);
    }
  }, [grant.organization_id, grant.workspace, date, profileId]);

  useEffect(() => {
    void loadTimeline();
  }, [loadTimeline]);

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
            <Clock size={18} className="text-[#008C83]" aria-hidden="true" />
            Daily Attendance Timeline (Asia/Karachi)
          </h2>
          <p className="text-xs text-muted-foreground">
            Verified office intervals, outside-office pauses, breaks, and unverified periods.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Calendar size={14} className="text-muted-foreground" aria-hidden="true" />
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-8 w-auto text-xs"
              aria-label="Select timeline date"
            />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={loadTimeline} disabled={loading} className="h-8 text-xs">
            <RefreshCw size={12} className={`mr-1 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}

      {!loading && !data?.attendance && (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          No attendance session recorded for {date}.
        </p>
      )}

      {data?.attendance && (
        <div className="space-y-4">
          {/* Intervals strip */}
          {data.intervals.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Presence &amp; Work Intervals
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {data.intervals.map((inv) => {
                  const isUnverified = inv.interval_category === "unverified";
                  const isOutside = inv.interval_category === "outside_office";
                  return (
                    <div
                      key={inv.id}
                      className={`rounded-xl border p-3 text-xs ${
                        isUnverified
                          ? "border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/30"
                          : isOutside
                            ? "border-orange-200 bg-orange-50/50 dark:border-orange-900 dark:bg-orange-950/20"
                            : "bg-muted/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">
                          {INTERVAL_LABELS[inv.interval_category] ?? inv.interval_category}
                        </span>
                        <StatusBadge
                          status={
                            isUnverified ? "pending" : isOutside ? "late" : "present"
                          }
                          label={fmtDur(inv.duration_seconds)}
                        />
                      </div>
                      <p className="mt-1 text-muted-foreground">
                        {fmtPkt(inv.started_at)} → {inv.ended_at ? fmtPkt(inv.ended_at) : "Ongoing"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {inv.work_location_name
                          ? `${inv.work_location_name} · `
                          : inv.nearest_office_name
                            ? `Nearest: ${inv.nearest_office_name} · `
                            : ""}
                        Source: {inv.source.replaceAll("_", " ")} · Confidence: {inv.evidence_confidence}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Chronological events */}
          {data.events.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Event Audit Log
              </p>
              <ol className="relative space-y-2 border-l border-border pl-4">
                {data.events.map((ev) => {
                  const meta = EVENT_LABELS[ev.event_type] ?? {
                    label: ev.event_type.replaceAll("_", " "),
                    icon: Clock,
                    tone: "text-foreground",
                  };
                  const Icon = meta.icon;
                  return (
                    <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background/60 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2">
                        <Icon size={14} className={meta.tone} aria-hidden="true" />
                        <span className="font-medium text-foreground">{meta.label}</span>
                        <span className="text-muted-foreground">
                          · {formatLocationDisplay({ locationState: ev.location_state, verifiedLocationName: ev.work_location_name })}
                        </span>
                        {!ev.work_location_name && ev.nearest_office_name && (
                          <span className="text-muted-foreground">(nearest: {ev.nearest_office_name})</span>
                        )}
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase text-muted-foreground">
                          {ev.source.replaceAll("_", " ")}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-muted-foreground">
                        {ev.distance_m != null && (
                          <span>
                            {Math.round(ev.distance_m)}m{ev.accuracy_m != null ? ` (±${Math.round(ev.accuracy_m)}m)` : ""}
                          </span>
                        )}
                        <span className="font-mono text-foreground">{fmtPkt(ev.effective_at)}</span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

