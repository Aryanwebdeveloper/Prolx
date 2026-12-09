"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  FileEdit,
  Info,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  Play,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
} from "lucide-react";
import { mutateWorkspace, type MutationState } from "@/app/dashboard/workspaces/actions";
import {
  AttendanceLocationProvider,
  useAttendanceLocation,
} from "@/components/prolx-os/attendance-location-provider";
import { EmployeeLocationDiagnostic } from "@/components/prolx-os/employee-location-diagnostic";
import { StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  enqueueOfflineAttendance,
  flushOfflineAttendanceQueue,
  listOfflineAttendance,
  type OfflineAttendanceEvent,
} from "@/lib/prolx-os/offline-attendance";
import { calculateWorkingHours } from "@/lib/prolx-os/attendance-intervals";
import { formatLocationDisplay } from "@/lib/prolx-os/geofence";
import type {
  AttendanceIntervalRecord,
  AttendancePolicy30,
  AuthorizedWorkLocation,
  LocationVerificationState,
} from "@/lib/prolx-os/attendance-types";
import type { OfficeGeofence } from "@/components/prolx-os/offline-attendance-panel";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export type TodayAttendanceState = {
  id: string;
  date: string;
  check_in: string | null;
  check_out: string | null;
  status: string;
  tracking_status: string | null;
  location_state?: string | null;
  work_mode?: string | null;
  work_location_name?: string | null;
  assigned_office_name?: string | null;
  nearest_office_name?: string | null;
  last_confirmed_location?: string | null;
  location_confidence?: string | null;
  last_verified_at?: string | null;
  last_heartbeat_at?: string | null;
  last_distance_m?: number | null;
  last_accuracy_m?: number | null;
  checkout_reason?: string | null;
  latest_exit_at?: string | null;
  latest_reentry_at?: string | null;
  office_presence_minutes?: number;
  verified_work_minutes?: number;
  outside_office_minutes?: number;
  break_minutes?: number;
  unverified_minutes?: number;
  approved_external_minutes?: number;
  span_minutes?: number;
  active_session_minutes?: number;
  inactive_gap_minutes?: number;
  scheduled_minutes?: number;
  potential_overtime_minutes?: number;
  approved_overtime_minutes?: number;
  engine_version: number;
  recorded_minutes: number;
  closed_break_seconds?: number;
  intervals?: AttendanceIntervalRecord[];
} | null;

export type OpenBreakState = {
  id: string;
  break_type: string;
  started_at: string;
} | null;

export type UnresolvedSessionItem = {
  id: string;
  business_date: string;
  check_in: string;
  tracking_status: string | null;
};

const initialState: MutationState = {};

function formatTimer(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatShortDuration(totalSeconds: number) {
  const mins = Math.max(0, Math.floor(totalSeconds / 60));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function formatClockTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function getLocationBadgeTone(state: LocationVerificationState): "present" | "pending" | "late" | "absent" | "checked_out" {
  switch (state) {
    case "Inside Office":
    case "Approved Remote Work":
    case "Approved Outdoor Duty":
      return "present";
    case "Outside Office":
    case "Outside Office — Verification Pending":
    case "Exit Pending":
    case "Entry Pending":
    case "Boundary / Rechecking":
    case "Location Unverified":
      return "pending";
    case "Permission Required":
    case "GPS Unavailable":
      return "late";
    default:
      return "checked_out";
  }
}

export function AttendanceCommandCenter(props: {
  grant: WorkspaceGrant;
  today: TodayAttendanceState;
  openBreak: OpenBreakState;
  offices: OfficeGeofence[];
  assignedOfficeId?: string | null;
  approvedWorkLocations?: AuthorizedWorkLocation[];
  policy?: Partial<AttendancePolicy30> | null;
  schedule?: {
    name: string;
    start_time: string;
    end_time: string;
    schedule_type: string;
    daily_minutes?: number | null;
    unpaid_break_minutes?: number | null;
  } | null;
  unresolvedSessions?: UnresolvedSessionItem[];
  todayApprovedLeaveHours?: number;
}) {
  const existingCtx = useAttendanceLocation();

  const mergedLocations: AuthorizedWorkLocation[] = useMemo(() => {
    const officeLocs: AuthorizedWorkLocation[] = props.offices.map((o) => ({
      id: o.id,
      name: o.name,
      address: o.address ?? null,
      location_type: "office",
      latitude: o.latitude,
      longitude: o.longitude,
      entry_radius_m: o.entry_radius_m,
      exit_radius_m: o.exit_radius_m ?? props.policy?.exit_radius_m ?? Math.max(200, o.entry_radius_m),
      gps_accuracy_m: o.gps_accuracy_m ?? props.policy?.gps_accuracy_m ?? 50,
      is_assigned: props.assignedOfficeId ? o.id === props.assignedOfficeId : false,
      active: o.active,
    }));
    return [...(props.approvedWorkLocations ?? []), ...officeLocs];
  }, [props.offices, props.assignedOfficeId, props.approvedWorkLocations, props.policy]);

  const isCheckedIn = Boolean(props.today?.check_in && !props.today?.check_out);
  const isCheckedOut = Boolean(props.today?.check_in && props.today?.check_out);
  const approvedWorkMode =
    props.today?.work_mode === "wfh" || props.today?.work_mode === "remote" || props.today?.work_mode === "field"
      ? (props.today.work_mode as "wfh" | "remote" | "field")
      : props.approvedWorkLocations?.some((w) => w.location_type === "home" || w.location_type === "temporary_remote")
        ? "wfh"
        : props.approvedWorkLocations?.some((w) => w.location_type === "client_site" || w.location_type === "field_work")
          ? "field"
          : "office";

  if (existingCtx) {
    return <AttendanceCommandCenterInner {...props} />;
  }

  return (
    <AttendanceLocationProvider
      orgId={props.grant.organization_id}
      locations={mergedLocations}
      assignedOfficeId={props.assignedOfficeId ?? null}
      assignedOfficeName={props.today?.assigned_office_name ?? null}
      policy={props.policy}
      hasActiveSession={isCheckedIn}
      isCheckedOut={isCheckedOut}
      approvedWorkMode={approvedWorkMode}
      initialLocationState={(props.today?.location_state as LocationVerificationState) || "Waiting for Location"}
      initialLastSyncIso={props.today?.last_heartbeat_at ?? null}
    >
      <AttendanceCommandCenterInner {...props} />
    </AttendanceLocationProvider>
  );
}

function AttendanceCommandCenterInner({
  grant,
  today,
  openBreak,
  offices,
  policy,
  schedule,
  unresolvedSessions = [],
  todayApprovedLeaveHours = 0,
}: {
  grant: WorkspaceGrant;
  today: TodayAttendanceState;
  openBreak: OpenBreakState;
  offices: OfficeGeofence[];
  approvedWorkLocations?: AuthorizedWorkLocation[];
  policy?: Partial<AttendancePolicy30> | null;
  schedule?: {
    name: string;
    start_time: string;
    end_time: string;
    schedule_type: string;
    daily_minutes?: number | null;
    unpaid_break_minutes?: number | null;
  } | null;
  unresolvedSessions?: UnresolvedSessionItem[];
  todayApprovedLeaveHours?: number;
}) {
  const router = useRouter();
  const loc = useAttendanceLocation()!;
  const [state, formAction, pending] = useActionState(mutateWorkspace, initialState);
  const [corrState, corrAction, corrPending] = useActionState(mutateWorkspace, initialState);
  const [breakType, setBreakType] = useState<"lunch" | "prayer" | "personal">("lunch");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [queue, setQueue] = useState<OfflineAttendanceEvent[]>([]);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  // Correction drawer state
  const [corrOpen, setCorrOpen] = useState(false);
  const [corrDate, setCorrDate] = useState(() => unresolvedSessions[0]?.business_date ?? new Date().toISOString().slice(0, 10));
  const [corrOrigIn, setCorrOrigIn] = useState<string | null>(() => unresolvedSessions[0]?.check_in ?? null);
  const [corrOrigOut, setCorrOrigOut] = useState<string | null>(null);

  const isCheckedIn = Boolean(today?.check_in && !today?.check_out);
  const isOnBreak = Boolean(isCheckedIn && openBreak);
  const isCheckedOut = Boolean(today?.check_in && today?.check_out);
  const hasPartialLeave = todayApprovedLeaveHours > 0 && todayApprovedLeaveHours < ((today?.scheduled_minutes ?? 480) / 60);
  const hasVerifiedWorkingInterval = Boolean(
    isCheckedIn &&
    !isOnBreak &&
    (loc.confirmedState === "Inside Office" ||
      loc.confirmedState === "Approved Remote Work" ||
      loc.confirmedState === "Approved Outdoor Duty")
  );

  // Live 1-second local UI timer (zero network requests!)
  useEffect(() => {
    if (!isCheckedIn) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isCheckedIn]);

  async function refreshQueue() {
    try {
      const items = await listOfflineAttendance();
      setQueue(items.filter((i) => i.orgId === grant.organization_id));
    } catch {
      setQueue([]);
    }
  }

  useEffect(() => {
    void refreshQueue();
  }, [grant.organization_id, loc.isOnline]);

  useEffect(() => {
    if (corrState.success) {
      const timer = setTimeout(() => setCorrOpen(false), 1200);
      return () => clearTimeout(timer);
    }
  }, [corrState.success]);

  // Compute authoritative daily working target from schedule (accounting for unpaid break minutes!)
  const effectiveScheduledMinutes = useMemo(() => {
    if (schedule?.daily_minutes && schedule.daily_minutes > 0) {
      return schedule.daily_minutes;
    }
    if (schedule?.start_time && schedule?.end_time) {
      const [sh, sm] = schedule.start_time.split(":").map(Number);
      const [eh, em] = schedule.end_time.split(":").map(Number);
      if (Number.isFinite(sh) && Number.isFinite(eh)) {
        const gross = Math.max(0, eh * 60 + (em || 0) - (sh * 60 + (sm || 0)));
        const unpaidBreak = schedule.unpaid_break_minutes ?? (gross >= 540 ? 60 : 0);
        const net = gross - unpaidBreak;
        if (net > 0) return net;
      }
    }
    return today?.scheduled_minutes ?? 480;
  }, [schedule, today?.scheduled_minutes]);

  // Compute non-overlapping working-hours breakdown
  const breakdown = useMemo(() => {
    const intervals = today?.intervals ?? [];
    const breaks = openBreak
      ? [{ id: openBreak.id, break_type: openBreak.break_type, started_at: openBreak.started_at, ended_at: null, is_paid: false }]
      : [];

    if (intervals.length > 0 && today?.check_in) {
      return calculateWorkingHours({
        sessionStartIso: today.check_in,
        sessionEndIso: today.check_out,
        nowMs,
        intervals,
        breaks,
        scheduledMinutes: effectiveScheduledMinutes,
        approvedOvertimeMinutes: today.approved_overtime_minutes ?? 0,
        overtimeThresholdMinutes: policy?.overtime_threshold_minutes ?? 30,
      });
    }

    // Fallback when no intervals array yet
    let fallbackWorkSec = (today?.verified_work_minutes ?? today?.recorded_minutes ?? 0) * 60;
    if (isCheckedIn && today?.check_in) {
      const checkInMs = new Date(today.check_in).getTime();
      const closedBreakMs = (today.closed_break_seconds ?? 0) * 1000;
      const openBreakMs = isOnBreak && openBreak ? Math.max(0, nowMs - new Date(openBreak.started_at).getTime()) : 0;
      fallbackWorkSec = Math.max(0, Math.floor((nowMs - checkInMs - closedBreakMs - openBreakMs) / 1000));
    }
    const schedSec = effectiveScheduledMinutes * 60;
    return {
      totalElapsedSeconds: fallbackWorkSec,
      verifiedOfficePresenceSeconds: (today?.office_presence_minutes ?? 0) * 60 || fallbackWorkSec,
      verifiedOfficeWorkingSeconds: fallbackWorkSec,
      outsideOfficeSeconds: (today?.outside_office_minutes ?? 0) * 60,
      authorizedBreakSeconds: (today?.break_minutes ?? 0) * 60,
      unpaidBreakSeconds: (today?.break_minutes ?? 0) * 60,
      paidBreakSeconds: 0,
      approvedRemoteSeconds: (today?.approved_external_minutes ?? 0) * 60,
      approvedOutdoorSeconds: 0,
      unverifiedSeconds: (today?.unverified_minutes ?? 0) * 60,
      recognizedWorkingSeconds: fallbackWorkSec,
      scheduledSeconds: schedSec,
      remainingTargetSeconds: Math.max(0, schedSec - fallbackWorkSec),
      potentialOvertimeSeconds: (today?.potential_overtime_minutes ?? 0) * 60,
      approvedOvertimeSeconds: (today?.approved_overtime_minutes ?? 0) * 60,
    };
  }, [today, openBreak, nowMs, isCheckedIn, isOnBreak, policy?.overtime_threshold_minutes]);

  async function queueOffline(eventType: OfflineAttendanceEvent["eventType"]) {
    setSyncBusy(true);
    setSyncMessage(null);
    try {
      await enqueueOfflineAttendance({
        id: crypto.randomUUID(),
        orgId: grant.organization_id,
        eventType,
        breakType: eventType === "start_break" ? breakType : null,
        deviceTimestamp: new Date().toISOString(),
        latitude: loc.latestCoords?.lat ?? null,
        longitude: loc.latestCoords?.lng ?? null,
        accuracyMeters: loc.latestCoords?.accuracy ?? null,
        deviceSessionId: loc.deviceSessionId,
        resetGeneration: policy?.reset_generation ?? 2,
      });
      await refreshQueue();
      setSyncMessage("Saved offline. Will sync automatically when reconnected.");
    } catch {
      setSyncMessage("Could not save offline event.");
    } finally {
      setSyncBusy(false);
    }
  }

  async function syncOfflineQueue() {
    if (!loc.isOnline || queue.length === 0) return;
    setSyncBusy(true);
    setSyncMessage(null);
    const res = await flushOfflineAttendanceQueue(grant.organization_id, policy?.reset_generation);
    await refreshQueue();
    if (res.synced > 0) setSyncMessage(`Synced ${res.synced} queued event(s).`);
    else if (res.lastError) setSyncMessage(`Sync stopped: ${res.lastError}`);
    setSyncBusy(false);
  }

  function openCorrectionFor(date: string, origIn: string | null = null, origOut: string | null = null) {
    setCorrDate(date);
    setCorrOrigIn(origIn);
    setCorrOrigOut(origOut);
    setCorrOpen(true);
  }

  const sessionLabel = isCheckedOut
    ? "Shift Completed"
    : isOnBreak
      ? "Checked In — On Break"
      : isCheckedIn
        ? loc.confirmedState === "Inside Office" ||
          loc.confirmedState === "Approved Remote Work" ||
          loc.confirmedState === "Approved Outdoor Duty"
          ? `Checked In — ${loc.confirmedState}`
          : loc.confirmedState === "Outside Office"
            ? "Checked In — Outside Office"
            : "Checked In — Location Unverified"
        : "Not Checked In";

  const sessionStatusKey = isCheckedOut
    ? "checked_out"
    : isOnBreak
      ? "pending"
      : hasVerifiedWorkingInterval
        ? "present"
        : isCheckedIn
          ? "pending"
          : "idle";

  const isPausedOutside = isCheckedIn && loc.confirmedState === "Outside Office";
  const isUnverified =
    isCheckedIn &&
    (loc.confirmedState === "Location Unverified" ||
      loc.confirmedState === "Outside Office — Verification Pending" ||
      loc.confirmedState === "GPS Unavailable");

  return (
    <div className="space-y-4">
      {/* Unresolved historical session notice */}
      {unresolvedSessions.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">
                {unresolvedSessions.length === 1
                  ? "An older attendance session needs review."
                  : `${unresolvedSessions.length} older attendance sessions need review.`}
              </p>
              <p className="mt-0.5 text-xs opacity-90">
                Latest unresolved date: {unresolvedSessions[0].business_date}. Today&apos;s attendance remains available.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => openCorrectionFor(unresolvedSessions[0].business_date, unresolvedSessions[0].check_in, null)}
            className="shrink-0 border-amber-300 bg-white text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
          >
            <FileEdit size={14} className="mr-1.5" aria-hidden="true" />
            Request Correction
          </Button>
        </div>
      )}

      {/* One-time Location Permission Prompt / Denied Guidance */}
      {(loc.permission === "prompt" || loc.permission === "denied") && (
        <div className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50/70 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Navigation className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">
                {loc.permission === "prompt"
                  ? "Enable automatic location verification"
                  : "Location permission is blocked in browser settings"}
              </p>
              <p className="mt-0.5 text-xs opacity-90">
                {loc.permission === "prompt"
                  ? "Allow location access once so Prolx OS can automatically verify your office presence without repeated manual clicks."
                  : "Enable location access in your browser site settings and click Retry, or submit an attendance correction request."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button type="button" size="sm" onClick={loc.requestLocationNow} className="bg-[#008C83] text-white hover:bg-[#00756E]">
              <MapPin size={14} className="mr-1.5" aria-hidden="true" />
              {loc.permission === "prompt" ? "Enable Location" : "Retry Location"}
            </Button>
          </div>
        </div>
      )}

      {/* Main Attendance Command Card */}
      <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          {/* Left: Status + Large Live Timer */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={sessionStatusKey} label={sessionLabel} />
              <StatusBadge
                status={getLocationBadgeTone(loc.confirmedState)}
                label={loc.confirmedState}
              />
              {hasPartialLeave && (
                <StatusBadge
                  status="pending"
                  label={`Partial-Day Leave (${todayApprovedLeaveHours}h)`}
                />
              )}
              {loc.candidateState !== loc.confirmedState && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  {loc.candidateState}
                </span>
              )}
              {schedule && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock size={13} aria-hidden="true" />
                  Shift: {schedule.name} ({schedule.start_time.slice(0, 5)} – {schedule.end_time.slice(0, 5)})
                </span>
              )}
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {isOnBreak
                  ? "Working time paused (on break)"
                  : isPausedOutside
                    ? "Office-hours paused (outside office)"
                    : isUnverified
                      ? "Location unverified (reconcilable)"
                      : isCheckedIn
                        ? "Verified working time today"
                        : "Recognized working time today"}
              </p>
              <p className="mt-1 font-mono text-4xl font-bold tracking-tight tabular-nums text-foreground sm:text-5xl">
                {formatTimer(breakdown.recognizedWorkingSeconds)}
              </p>
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
              <span>First check-in: <strong className="text-foreground">{formatClockTime(today?.check_in)}</strong></span>
              <span>Latest exit: <strong className="text-foreground">{formatClockTime(today?.latest_exit_at)}</strong></span>
              <span>Latest re-entry: <strong className="text-foreground">{formatClockTime(today?.latest_reentry_at)}</strong></span>
              <span>Final checkout: <strong className="text-foreground">{formatClockTime(today?.check_out)}</strong></span>
              {isOnBreak && openBreak && (
                <span className="text-amber-600 dark:text-amber-400">
                  Break started: <strong>{formatClockTime(openBreak.started_at)}</strong> ({openBreak.break_type})
                </span>
              )}
            </div>
          </div>

          {/* Right: State-aware Action Controls */}
          <div className="flex flex-col gap-3 sm:items-end">
            {loc.isOnline ? (
              <div className="flex flex-wrap items-center gap-2.5">
                {!isCheckedIn && (
                  <form action={formAction}>
                    <input type="hidden" name="org" value={grant.organization_id} />
                    <input type="hidden" name="workspace" value="staff" />
                    <input type="hidden" name="intent" value="attendance" />
                    <input type="hidden" name="id" value={crypto.randomUUID()} />
                    <input type="hidden" name="status" value="check_in" />
                    <input type="hidden" name="lat" value={loc.latestCoords?.lat ?? ""} />
                    <input type="hidden" name="lng" value={loc.latestCoords?.lng ?? ""} />
                    <input type="hidden" name="accuracy" value={loc.latestCoords?.accuracy ?? ""} />
                    <input type="hidden" name="deviceSession" value={loc.deviceSessionId} />
                    <input type="hidden" name="source" value="manual" />
                    <Button type="submit" disabled={pending} size="lg" className="h-11 bg-[#16A34A] px-6 text-white hover:bg-[#15803D]">
                      <LogIn size={18} className="mr-2" aria-hidden="true" />
                      {pending ? "Checking in..." : isCheckedOut ? "Check In Again" : "Check In"}
                    </Button>
                  </form>
                )}

                {isCheckedIn && !isOnBreak && (
                  <>
                    <form action={formAction} className="flex items-center gap-2">
                      <input type="hidden" name="org" value={grant.organization_id} />
                      <input type="hidden" name="workspace" value="staff" />
                      <input type="hidden" name="intent" value="attendance" />
                      <input type="hidden" name="id" value={crypto.randomUUID()} />
                      <input type="hidden" name="status" value="start_break" />
                      <input type="hidden" name="lat" value={loc.latestCoords?.lat ?? ""} />
                      <input type="hidden" name="lng" value={loc.latestCoords?.lng ?? ""} />
                      <input type="hidden" name="accuracy" value={loc.latestCoords?.accuracy ?? ""} />
                      <input type="hidden" name="deviceSession" value={loc.deviceSessionId} />
                      <select
                        name="breakType"
                        aria-label="Break type"
                        value={breakType}
                        onChange={(e) => setBreakType(e.target.value as "lunch" | "prayer" | "personal")}
                        className="h-11 rounded-md border bg-background px-2.5 text-sm"
                      >
                        <option value="lunch">Lunch break</option>
                        <option value="prayer">Prayer break</option>
                        <option value="personal">Personal break</option>
                      </select>
                      <Button type="submit" disabled={pending} variant="outline" size="lg" className="h-11">
                        <Coffee size={17} className="mr-2" aria-hidden="true" />
                        Start Break
                      </Button>
                    </form>

                    <form action={formAction}>
                      <input type="hidden" name="org" value={grant.organization_id} />
                      <input type="hidden" name="workspace" value="staff" />
                      <input type="hidden" name="intent" value="attendance" />
                      <input type="hidden" name="id" value={crypto.randomUUID()} />
                      <input type="hidden" name="status" value="check_out" />
                      <input type="hidden" name="lat" value={loc.latestCoords?.lat ?? ""} />
                      <input type="hidden" name="lng" value={loc.latestCoords?.lng ?? ""} />
                      <input type="hidden" name="accuracy" value={loc.latestCoords?.accuracy ?? ""} />
                      <input type="hidden" name="deviceSession" value={loc.deviceSessionId} />
                      <Button type="submit" disabled={pending} size="lg" className="h-11 bg-[#DC2626] px-5 text-white hover:bg-[#B91C1C]">
                        <LogOut size={18} className="mr-2" aria-hidden="true" />
                        End Shift
                      </Button>
                    </form>
                  </>
                )}

                {isOnBreak && (
                  <>
                    <form action={formAction}>
                      <input type="hidden" name="org" value={grant.organization_id} />
                      <input type="hidden" name="workspace" value="staff" />
                      <input type="hidden" name="intent" value="attendance" />
                      <input type="hidden" name="id" value={crypto.randomUUID()} />
                      <input type="hidden" name="status" value="end_break" />
                      <input type="hidden" name="lat" value={loc.latestCoords?.lat ?? ""} />
                      <input type="hidden" name="lng" value={loc.latestCoords?.lng ?? ""} />
                      <input type="hidden" name="accuracy" value={loc.latestCoords?.accuracy ?? ""} />
                      <input type="hidden" name="deviceSession" value={loc.deviceSessionId} />
                      <Button type="submit" disabled={pending} size="lg" className="h-11 bg-[#008C83] px-5 text-white hover:bg-[#00756E]">
                        <Play size={17} className="mr-2" aria-hidden="true" />
                        End Break
                      </Button>
                    </form>

                    <form action={formAction}>
                      <input type="hidden" name="org" value={grant.organization_id} />
                      <input type="hidden" name="workspace" value="staff" />
                      <input type="hidden" name="intent" value="attendance" />
                      <input type="hidden" name="id" value={crypto.randomUUID()} />
                      <input type="hidden" name="status" value="check_out" />
                      <input type="hidden" name="lat" value={loc.latestCoords?.lat ?? ""} />
                      <input type="hidden" name="lng" value={loc.latestCoords?.lng ?? ""} />
                      <input type="hidden" name="accuracy" value={loc.latestCoords?.accuracy ?? ""} />
                      <input type="hidden" name="deviceSession" value={loc.deviceSessionId} />
                      <Button type="submit" disabled={pending} variant="destructive" size="lg" className="h-11 px-5">
                        <LogOut size={18} className="mr-2" aria-hidden="true" />
                        End Shift
                      </Button>
                    </form>
                  </>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {!isCheckedIn && (
                  <Button type="button" disabled={syncBusy} onClick={() => queueOffline("check_in")} className="bg-[#16A34A] text-white">
                    Queue Check In (Offline)
                  </Button>
                )}
                {isCheckedIn && (
                  <Button type="button" disabled={syncBusy} variant="destructive" onClick={() => queueOffline("check_out")}>
                    Queue End Shift (Offline)
                  </Button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => router.refresh()} className="h-8 text-xs">
                <RefreshCw size={13} className="mr-1.5 text-[#008C83]" aria-hidden="true" />
                Refresh Status
              </Button>
              {(loc.confirmedState === "GPS Unavailable" ||
                loc.confirmedState === "Location Unverified" ||
                loc.confirmedState === "Outside Office — Verification Pending" ||
                loc.isStale) && (
                  <Button type="button" variant="ghost" size="sm" onClick={loc.requestLocationNow} className="h-8 text-xs">
                    <RefreshCw size={13} className="mr-1.5 text-[#008C83]" aria-hidden="true" />
                    Retry Location
                  </Button>
                )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => openCorrectionFor(today?.date ?? new Date().toISOString().slice(0, 10), today?.check_in ?? null, today?.check_out ?? null)}
                className="h-8 text-xs"
              >
                <FileEdit size={14} className="mr-1.5 text-[#008C83]" aria-hidden="true" />
                Request Correction
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setPrivacyOpen((v) => !v)} className="h-8 text-xs text-muted-foreground">
                <Info size={13} className="mr-1" aria-hidden="true" />
                Privacy
              </Button>
            </div>
          </div>
        </div>

        {/* Duration Breakdown Grid */}
        <div className="mt-5 grid grid-cols-2 gap-2.5 border-t pt-4 sm:grid-cols-4 lg:grid-cols-7">
          <div className="rounded-lg bg-muted/40 p-2.5">
            <p className="text-[11px] text-muted-foreground">Office Presence</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">{formatShortDuration(breakdown.verifiedOfficePresenceSeconds)}</p>
          </div>
          <div className="rounded-lg bg-muted/40 p-2.5">
            <p className="text-[11px] text-muted-foreground">Verified Work</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatShortDuration(breakdown.verifiedOfficeWorkingSeconds)}
            </p>
          </div>
          <div className="rounded-lg bg-muted/40 p-2.5">
            <p className="text-[11px] text-muted-foreground">Outside Office</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-400">
              {formatShortDuration(breakdown.outsideOfficeSeconds)}
            </p>
          </div>
          <div className="rounded-lg bg-muted/40 p-2.5">
            <p className="text-[11px] text-muted-foreground">Break Time</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">{formatShortDuration(breakdown.authorizedBreakSeconds)}</p>
          </div>
          <div className="rounded-lg bg-muted/40 p-2.5">
            <p className="text-[11px] text-muted-foreground">Unverified</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">{formatShortDuration(breakdown.unverifiedSeconds)}</p>
          </div>
          <div className="rounded-lg bg-muted/40 p-2.5">
            <p className="text-[11px] text-muted-foreground">Daily Target</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">{formatShortDuration(breakdown.scheduledSeconds)}</p>
          </div>
          <div className="rounded-lg bg-muted/40 p-2.5">
            <p className="text-[11px] text-muted-foreground">Overtime (Pot. / Appr.)</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums">
              {formatShortDuration(breakdown.potentialOvertimeSeconds)} / {formatShortDuration(breakdown.approvedOvertimeSeconds)}
            </p>
          </div>
        </div>

        {/* Feedback banners */}
        {state.error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
            {state.error}
          </p>
        )}
        {state.success && (
          <p role="status" className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 size={16} aria-hidden="true" />
            Attendance updated.
          </p>
        )}

        {/* Connectivity & Telemetry strip */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              {loc.isOnline ? (
                <>
                  <Wifi size={14} className="text-emerald-600" aria-hidden="true" />
                  <span>{loc.syncStatus}</span>
                </>
              ) : (
                <>
                  <WifiOff size={14} className="text-amber-600" aria-hidden="true" />
                  <span>Offline — queuing locally</span>
                </>
              )}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-[#008C83]" aria-hidden="true" />
              <span>
                {isCheckedOut ? "Last observed: " : ""}
                {formatLocationDisplay({
                  locationState: loc.confirmedState !== "Waiting for Location" ? loc.confirmedState : today?.location_state,
                  verifiedLocationName: loc.locationName ?? today?.work_location_name,
                  workMode: today?.work_mode,
                })}
                {loc.distanceMeters != null ? ` (${loc.distanceMeters.toLocaleString()}m)` : ""}
                {loc.accuracyMeters != null ? ` · ±${loc.accuracyMeters}m` : ""}
                {!loc.locationName && (today?.assigned_office_name || loc.nearestOfficeName || today?.nearest_office_name)
                  ? ` · Assigned: ${today?.assigned_office_name ?? loc.nearestOfficeName ?? today?.nearest_office_name}`
                  : ""}
                {(loc.lastConfirmedLocation ?? today?.last_confirmed_location) &&
                  !(loc.locationName ?? today?.work_location_name)
                  ? ` · Last verified: ${loc.lastConfirmedLocation ?? today?.last_confirmed_location}`
                  : ""}
              </span>
            </span>
            <span>
              Last GPS observation:{" "}
              <strong className="text-foreground">
                {loc.lastVerifiedAtMs
                  ? formatClockTime(new Date(loc.lastVerifiedAtMs).toISOString())
                  : formatClockTime(today?.last_verified_at)}
              </strong>
            </span>
            <span>
              Last server sync:{" "}
              <strong className="text-foreground">
                {loc.lastServerSyncAtMs
                  ? formatClockTime(new Date(loc.lastServerSyncAtMs).toISOString())
                  : formatClockTime(today?.last_heartbeat_at)}
              </strong>
            </span>
            {loc.nextHeartbeatAtMs && isCheckedIn && (
              <span>
                Next heartbeat:{" "}
                <strong className="text-foreground">
                  {formatClockTime(new Date(loc.nextHeartbeatAtMs).toISOString())}
                </strong>
              </span>
            )}
          </div>

          {queue.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="font-medium text-amber-600 dark:text-amber-400">{queue.length} pending sync</span>
              <Button type="button" size="sm" variant="outline" disabled={!loc.isOnline || syncBusy} onClick={syncOfflineQueue} className="h-7 text-xs">
                <RefreshCw size={12} className="mr-1" aria-hidden="true" />
                Sync now
              </Button>
            </div>
          )}
        </div>

        {privacyOpen && (
          <div className="mt-3 rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground space-y-1">
            <p className="font-semibold text-foreground">Location Monitoring &amp; Privacy Notice</p>
            <p>
              Location verification runs only while you are in the authorized attendance workspace during active shifts, and stops automatically on final checkout or sign-out.
              Prolx OS stores only minimal verification evidence (office distance, accuracy, and transition timestamps) — never continuous off-duty movement routes.
              Authorized HR and administrators may review attendance intervals, and you can request corrections anytime.
            </p>
          </div>
        )}
        {syncMessage && <p className="mt-2 text-xs text-muted-foreground">{syncMessage}</p>}
        {loc.errorMessage && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">{loc.errorMessage}</p>}
      </section>

      {/* Employee Location Verification Diagnostic, Live Map, Mobile Verify & Review Request */}
      <EmployeeLocationDiagnostic
        grant={grant}
        offices={offices}
        activeAttendanceId={today?.id ?? null}
      />

      {/* Attendance Correction Side Drawer */}
      <Sheet open={corrOpen} onOpenChange={setCorrOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Request Attendance Correction</SheetTitle>
            <SheetDescription>
              Propose corrected check-in or check-out times. Your HR team will review and update your record.
            </SheetDescription>
          </SheetHeader>

          <form action={corrAction} className="mt-6 space-y-4">
            <input type="hidden" name="org" value={grant.organization_id} />
            <input type="hidden" name="workspace" value="staff" />
            <input type="hidden" name="intent" value="correction-request" />

            <label className="grid gap-1.5 text-sm font-medium">
              <span>Business date <span className="text-red-500">*</span></span>
              <Input
                name="date"
                type="date"
                required
                value={corrDate}
                onChange={(e) => setCorrDate(e.target.value)}
              />
            </label>

            {(corrOrigIn || corrOrigOut) && (
              <div className="rounded-lg border bg-muted/40 p-3 text-xs">
                <p className="font-semibold text-foreground">Original recorded times</p>
                <div className="mt-1.5 grid grid-cols-2 gap-2 text-muted-foreground">
                  <div>Check-in: <strong className="text-foreground">{formatClockTime(corrOrigIn)}</strong></div>
                  <div>Check-out: <strong className="text-foreground">{formatClockTime(corrOrigOut)}</strong></div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-sm font-medium">
                <span>Proposed check-in <span className="text-red-500">*</span></span>
                <Input name="checkIn" type="time" defaultValue="09:00" required />
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                <span>Proposed check-out</span>
                <Input name="checkOut" type="time" defaultValue="18:00" />
              </label>
            </div>

            <label className="grid gap-1.5 text-sm font-medium">
              <span>Reason (minimum 10 characters) <span className="text-red-500">*</span></span>
              <Textarea
                name="reason"
                required
                minLength={10}
                maxLength={1000}
                rows={4}
                placeholder="Explain why this attendance record needs correction (e.g. GPS unavailable during client visit)."
              />
            </label>

            {corrState.error && (
              <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                {corrState.error}
              </p>
            )}
            {corrState.success && (
              <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                Correction request submitted for HR review.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCorrOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={corrPending} className="bg-[#008C83] text-white hover:bg-[#00756E]">
                {corrPending ? "Submitting..." : "Submit Request"}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}
