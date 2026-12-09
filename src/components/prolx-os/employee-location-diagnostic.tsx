"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Compass,
  Flag,
  Loader2,
  LocateFixed,
  MapPin,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { submitOfficeLocationReviewRequestAction } from "@/app/dashboard/workspaces/office-actions";
import { useAttendanceLocation } from "@/components/prolx-os/attendance-location-provider";
import { StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { LocationVerificationState } from "@/lib/prolx-os/attendance-types";

function formatObservationTime(ms: number | null, fallbackIso?: string | null): string {
  const iso = ms ? new Date(ms).toISOString() : fallbackIso;
  if (!iso) return "Waiting for GPS...";
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: "Asia/Karachi",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function getDiagnosticTone(
  state: LocationVerificationState
): "present" | "pending" | "late" | "absent" | "checked_out" {
  if (
    state === "Inside Office" ||
    state === "Approved Remote Work" ||
    state === "Approved Outdoor Duty"
  ) {
    return "present";
  }
  if (state === "Permission Required" || state === "GPS Unavailable") {
    return "late";
  }
  return "pending";
}

export function EmployeeLocationDiagnostic({
  orgId,
  fallbackAssignedOfficeName,
  fallbackLastVerifiedIso,
  fallbackDistanceMeters,
  fallbackAccuracyMeters,
}: {
  orgId: string;
  fallbackAssignedOfficeName?: string | null;
  fallbackLastVerifiedIso?: string | null;
  fallbackDistanceMeters?: number | null;
  fallbackAccuracyMeters?: number | null;
}) {
  const loc = useAttendanceLocation();
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!loc) return null;

  const assignedOffice =
    loc.assignedOfficeName || fallbackAssignedOfficeName || loc.nearestOfficeName || "Organization Office";
  const distanceMeters = loc.assignedOfficeDistanceMeters ?? loc.distanceMeters ?? fallbackDistanceMeters ?? null;
  const accuracyMeters = loc.accuracyMeters ?? fallbackAccuracyMeters ?? null;
  const displayState: LocationVerificationState =
    loc.confirmedState === "Outside Office — Verification Pending"
      ? "Location Unverified"
      : loc.confirmedState;

  const accuracyExceedsThreshold =
    accuracyMeters !== null && accuracyMeters > loc.effectiveMaxAccuracyMeters;

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!loc) return;
    setSubmitting(true);
    const res = await submitOfficeLocationReviewRequestAction({
      orgId,
      officeId: loc.assignedOfficeId,
      officeName: assignedOffice,
      observedLat: loc.latestCoords?.lat ?? null,
      observedLng: loc.latestCoords?.lng ?? null,
      observedAccuracyMeters: accuracyMeters,
      observedDistanceMeters: distanceMeters,
      classification: displayState,
      reason,
    });
    setSubmitting(false);
    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success(res.success ?? "Office location review request submitted.");
      setReason("");
      setReviewOpen(false);
    }
  }

  return (
    <section
      aria-label="Employee Location Verification Diagnostic"
      className="rounded-xl border bg-muted/20 p-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Compass size={16} className="shrink-0 text-[#008C83]" aria-hidden="true" />
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
              Location Verification Diagnostic
            </h3>
            <p className="text-[11px] text-muted-foreground">
              On-device GPS verification · Geofence {loc.effectiveEntryRadiusMeters}m entry /{" "}
              {loc.effectiveExitRadiusMeters}m exit (max uncertainty ±{loc.effectiveMaxAccuracyMeters}m)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loc.isRetryingLocation}
            onClick={loc.requestLocationNow}
            className="h-8 text-xs"
          >
            <RefreshCw
              size={13}
              className={`mr-1.5 text-[#008C83] ${loc.isRetryingLocation ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            {loc.isRetryingLocation ? "Acquiring GPS..." : "Retry Location"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setReviewOpen(true)}
            className="h-8 text-xs"
          >
            <Flag size={13} className="mr-1.5 text-amber-600" aria-hidden="true" />
            Request Office Location Review
          </Button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-lg border bg-background p-2.5">
          <p className="text-[11px] text-muted-foreground">Assigned Office</p>
          <p className="mt-0.5 truncate text-xs font-semibold text-foreground" title={assignedOffice}>
            {assignedOffice}
          </p>
        </div>

        <div className="rounded-lg border bg-background p-2.5">
          <p className="text-[11px] text-muted-foreground">Distance from Office</p>
          <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-foreground">
            {distanceMeters !== null ? `${distanceMeters.toLocaleString()} m` : "Measuring..."}
          </p>
        </div>

        <div className="rounded-lg border bg-background p-2.5">
          <p className="text-[11px] text-muted-foreground">GPS Accuracy</p>
          <p
            className={`mt-0.5 font-mono text-xs font-semibold tabular-nums ${
              accuracyExceedsThreshold ? "text-amber-600 dark:text-amber-400" : "text-foreground"
            }`}
          >
            {accuracyMeters !== null ? `±${accuracyMeters} m` : "—"}
          </p>
        </div>

        <div className="rounded-lg border bg-background p-2.5">
          <p className="text-[11px] text-muted-foreground">Classification</p>
          <div className="mt-0.5 flex items-center gap-1.5">
            <StatusBadge status={getDiagnosticTone(displayState)} label={displayState} />
          </div>
        </div>

        <div className="col-span-2 rounded-lg border bg-background p-2.5 sm:col-span-1">
          <p className="text-[11px] text-muted-foreground">Last GPS Observation</p>
          <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-foreground">
            {formatObservationTime(loc.lastVerifiedAtMs, fallbackLastVerifiedIso)}
          </p>
        </div>
      </div>

      {(loc.errorMessage || accuracyExceedsThreshold) && (
        <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertCircle size={14} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            {loc.errorMessage ||
              `Indoor GPS signal is currently ±${accuracyMeters}m (above the ±${loc.effectiveMaxAccuracyMeters}m certainty threshold). Classification stays Location Unverified rather than falsely marking Outside Office. Move closer to a window or click Retry Location.`}
          </span>
        </div>
      )}

      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Request Office Location Review</DialogTitle>
            <DialogDescription>
              Report an inaccurate office geofence or wrong office assignment to Administration &amp; HR. This sends a
              diagnostic report without modifying the official office coordinates directly.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitReview} className="space-y-4">
            <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Assigned Office:</span>
                <strong className="text-foreground">{assignedOffice}</strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Measured Distance:</span>
                <strong className="font-mono text-foreground">
                  {distanceMeters !== null ? `${distanceMeters.toLocaleString()} m` : "Unavailable"}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">GPS Accuracy:</span>
                <strong className="font-mono text-foreground">
                  {accuracyMeters !== null ? `±${accuracyMeters} m` : "Unavailable"}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Current Classification:</span>
                <strong className="text-foreground">{displayState}</strong>
              </div>
            </div>

            <div>
              <Label htmlFor="office-review-reason">What are you experiencing? *</Label>
              <Textarea
                id="office-review-reason"
                required
                minLength={8}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. I am physically inside IT Park Room 2 on office Wi-Fi, but the system shows 35 km distance from the saved office pin."
                className="mt-1.5"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReviewOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting || reason.trim().length < 8}
                className="bg-[#008C83] text-white hover:bg-[#00756E]"
              >
                {submitting ? (
                  <>
                    <Loader2 size={14} className="mr-1.5 animate-spin" />
                    Sending...
                  </>
                ) : (
                  <>
                    <LocateFixed size={14} className="mr-1.5" />
                    Submit Review Request
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
