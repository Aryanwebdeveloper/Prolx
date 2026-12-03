"use client";

import { useActionState, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  FileEdit,
  LogIn,
  LogOut,
  MapPin,
  Play,
  RefreshCw,
  Wifi,
  WifiOff,
} from "lucide-react";
import { mutateWorkspace, type MutationState } from "@/app/dashboard/workspaces/actions";
import { StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  distanceMeters,
  enqueueOfflineAttendance,
  listOfflineAttendance,
  removeOfflineAttendance,
  type OfflineAttendanceEvent,
} from "@/lib/prolx-os/offline-attendance";
import type { OfficeGeofence } from "@/components/prolx-os/offline-attendance-panel";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export type TodayAttendanceState = {
  id: string;
  date: string;
  check_in: string | null;
  check_out: string | null;
  status: string;
  tracking_status: string | null;
  work_mode?: string | null;
  engine_version: number;
  recorded_minutes: number;
  closed_break_seconds?: number;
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

function formatClockTime(iso: string | null) {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function AttendanceCommandCenter({
  grant,
  today,
  openBreak,
  offices,
  schedule,
  unresolvedSessions = [],
}: {
  grant: WorkspaceGrant;
  today: TodayAttendanceState;
  openBreak: OpenBreakState;
  offices: OfficeGeofence[];
  schedule?: { name: string; start_time: string; end_time: string; schedule_type: string } | null;
  unresolvedSessions?: UnresolvedSessionItem[];
}) {
  const [state, formAction, pending] = useActionState(mutateWorkspace, initialState);
  const [corrState, corrAction, corrPending] = useActionState(mutateWorkspace, initialState);
  const [breakType, setBreakType] = useState<"lunch" | "prayer" | "personal">("lunch");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<OfflineAttendanceEvent[]>([]);
  const [geoStatus, setGeoStatus] = useState<{ label: string; verified: boolean | null }>({
    label: "Location check available",
    verified: null,
  });
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  // Correction drawer state
  const [corrOpen, setCorrOpen] = useState(false);
  const [corrDate, setCorrDate] = useState(() => unresolvedSessions[0]?.business_date ?? new Date().toISOString().slice(0, 10));
  const [corrOrigIn, setCorrOrigIn] = useState<string | null>(() => unresolvedSessions[0]?.check_in ?? null);
  const [corrOrigOut, setCorrOrigOut] = useState<string | null>(null);

  const isCheckedIn = Boolean(today?.check_in && !today?.check_out);
  const isOnBreak = Boolean(isCheckedIn && openBreak);
  const isCheckedOut = Boolean(today?.check_in && today?.check_out);

  // Live working-time clock
  useEffect(() => {
    if (!isCheckedIn) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isCheckedIn]);

  // Connectivity + offline queue
  async function refreshQueue() {
    try {
      const items = await listOfflineAttendance();
      setQueue(items.filter((i) => i.orgId === grant.organization_id));
    } catch {
      setQueue([]);
    }
  }

  useEffect(() => {
    setOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    refreshQueue();
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [grant.organization_id]);

  // Close correction drawer on success
  useEffect(() => {
    if (corrState.success) {
      const timer = setTimeout(() => setCorrOpen(false), 1200);
      return () => clearTimeout(timer);
    }
  }, [corrState.success]);

  let elapsedSeconds = (today?.recorded_minutes ?? 0) * 60;
  if (isCheckedIn && today?.check_in) {
    const checkInMs = new Date(today.check_in).getTime();
    const closedBreakMs = (today.closed_break_seconds ?? 0) * 1000;
    const openBreakMs = isOnBreak && openBreak ? Math.max(0, nowMs - new Date(openBreak.started_at).getTime()) : 0;
    elapsedSeconds = Math.max(0, Math.floor((nowMs - checkInMs - closedBreakMs - openBreakMs) / 1000));
  }

  function verifyLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoStatus({ label: "Location services unavailable on this device.", verified: false });
      return;
    }
    setGeoStatus({ label: "Checking office location...", verified: null });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        const activeOffices = offices.filter((o) => o.active && o.latitude !== null && o.longitude !== null);
        if (activeOffices.length === 0) {
          setGeoStatus({ label: `GPS ready (±${Math.round(accuracy)}m accuracy).`, verified: true });
          return;
        }
        let nearest: { name: string; dist: number; inside: boolean } | null = null;
        for (const office of activeOffices) {
          const dist = distanceMeters(latitude, longitude, Number(office.latitude), Number(office.longitude));
          const inside = dist <= office.entry_radius_m;
          if (!nearest || dist < nearest.dist) nearest = { name: office.name, dist: Math.round(dist), inside };
        }
        if (nearest) {
          setGeoStatus({
            label: nearest.inside
              ? `Verified at ${nearest.name} (${nearest.dist}m · ±${Math.round(accuracy)}m)`
              : `Outside ${nearest.name} (${nearest.dist}m away · ±${Math.round(accuracy)}m)`,
            verified: nearest.inside,
          });
        }
      },
      (err) => setGeoStatus({ label: `Location error: ${err.message}`, verified: false }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }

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
      });
      await refreshQueue();
      setSyncMessage("Saved offline. Will sync when connection is restored.");
    } catch {
      setSyncMessage("Could not save offline event.");
    } finally {
      setSyncBusy(false);
    }
  }

  async function syncOfflineQueue() {
    if (!online || queue.length === 0) return;
    setSyncBusy(true);
    setSyncMessage(null);
    let synced = 0;
    for (const item of queue) {
      const fd = new FormData();
      fd.set("org", item.orgId);
      fd.set("workspace", "staff");
      fd.set("intent", "attendance");
      fd.set("id", item.id);
      fd.set("status", item.eventType);
      if (item.breakType) fd.set("breakType", item.breakType);
      const res = await mutateWorkspace({}, fd);
      if (!res.error) {
        await removeOfflineAttendance(item.id);
        synced++;
      } else {
        setSyncMessage(`Sync stopped: ${res.error}`);
        break;
      }
    }
    await refreshQueue();
    if (synced > 0) setSyncMessage(`Synced ${synced} queued event(s).`);
    setSyncBusy(false);
  }

  function openCorrectionFor(date: string, origIn: string | null = null, origOut: string | null = null) {
    setCorrDate(date);
    setCorrOrigIn(origIn);
    setCorrOrigOut(origOut);
    setCorrOpen(true);
  }

  const sessionLabel = isOnBreak
    ? "On break"
    : isCheckedIn
      ? "Checked in"
      : isCheckedOut
        ? "Checked out"
        : "Not checked in";

  const sessionStatusKey = isOnBreak ? "pending" : isCheckedIn ? "present" : isCheckedOut ? "checked_out" : "idle";

  return (
    <div className="space-y-4">
      {/* Unresolved historical session notice — non-blocking! */}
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

      {/* Main Attendance Command Card */}
      <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          {/* Left: Status + Large Live Timer */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge status={sessionStatusKey} label={sessionLabel} />
              {schedule && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <Clock size={13} aria-hidden="true" />
                  Shift: {schedule.name} ({schedule.start_time.slice(0, 5)} – {schedule.end_time.slice(0, 5)})
                </span>
              )}
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {isOnBreak ? "Working time paused (on break)" : isCheckedIn ? "Today's working time" : "Recorded today"}
              </p>
              <p className="mt-1 font-mono text-4xl font-bold tracking-tight tabular-nums text-foreground sm:text-5xl">
                {formatTimer(elapsedSeconds)}
              </p>
            </div>

            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
              <span>Check-in: <strong className="text-foreground">{formatClockTime(today?.check_in ?? null)}</strong></span>
              <span>Check-out: <strong className="text-foreground">{formatClockTime(today?.check_out ?? null)}</strong></span>
              {isOnBreak && openBreak && (
                <span className="text-amber-600 dark:text-amber-400">
                  Break started: <strong>{formatClockTime(openBreak.started_at)}</strong> ({openBreak.break_type})
                </span>
              )}
            </div>
          </div>

          {/* Right: State-aware Action Controls */}
          <div className="flex flex-col gap-3 sm:items-end">
            {online ? (
              <div className="flex flex-wrap items-center gap-2.5">
                {!isCheckedIn && (
                  <form action={formAction}>
                    <input type="hidden" name="org" value={grant.organization_id} />
                    <input type="hidden" name="workspace" value="staff" />
                    <input type="hidden" name="intent" value="attendance" />
                    <input type="hidden" name="id" value={crypto.randomUUID()} />
                    <input type="hidden" name="status" value="check_in" />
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
                        Take Break
                      </Button>
                    </form>

                    <form action={formAction}>
                      <input type="hidden" name="org" value={grant.organization_id} />
                      <input type="hidden" name="workspace" value="staff" />
                      <input type="hidden" name="intent" value="attendance" />
                      <input type="hidden" name="id" value={crypto.randomUUID()} />
                      <input type="hidden" name="status" value="check_out" />
                      <Button type="submit" disabled={pending} size="lg" className="h-11 bg-[#DC2626] px-5 text-white hover:bg-[#B91C1C]">
                        <LogOut size={18} className="mr-2" aria-hidden="true" />
                        Check Out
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
                      <Button type="submit" disabled={pending} size="lg" className="h-11 bg-[#008C83] px-5 text-white hover:bg-[#00756E]">
                        <Play size={17} className="mr-2" aria-hidden="true" />
                        Resume Work
                      </Button>
                    </form>

                    <form action={formAction}>
                      <input type="hidden" name="org" value={grant.organization_id} />
                      <input type="hidden" name="workspace" value="staff" />
                      <input type="hidden" name="intent" value="attendance" />
                      <input type="hidden" name="id" value={crypto.randomUUID()} />
                      <input type="hidden" name="status" value="check_out" />
                      <Button type="submit" disabled={pending} variant="destructive" size="lg" className="h-11 px-5">
                        <LogOut size={18} className="mr-2" aria-hidden="true" />
                        Check Out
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
                    Queue Check Out (Offline)
                  </Button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={verifyLocation} className="h-8 text-xs">
                <MapPin size={14} className="mr-1.5 text-[#008C83]" aria-hidden="true" />
                Verify Office Location
              </Button>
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
            </div>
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

        {/* Connectivity & Location status strip */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              {online ? (
                <>
                  <Wifi size={14} className="text-emerald-600" aria-hidden="true" />
                  <span>Connected — attendance is up to date.</span>
                </>
              ) : (
                <>
                  <WifiOff size={14} className="text-amber-600" aria-hidden="true" />
                  <span>Offline — actions will sync when reconnected.</span>
                </>
              )}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={14} className={geoStatus.verified ? "text-emerald-600" : "text-muted-foreground"} aria-hidden="true" />
              <span>{geoStatus.label}</span>
            </span>
          </div>

          {queue.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="font-medium text-amber-600 dark:text-amber-400">{queue.length} pending sync</span>
              <Button type="button" size="sm" variant="outline" disabled={!online || syncBusy} onClick={syncOfflineQueue} className="h-7 text-xs">
                <RefreshCw size={12} className="mr-1" aria-hidden="true" />
                Sync now
              </Button>
            </div>
          )}
        </div>
        {syncMessage && <p className="mt-2 text-xs text-muted-foreground">{syncMessage}</p>}
      </section>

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
                placeholder="Explain why this attendance record needs correction (e.g. forgot to check out before leaving client site)."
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

