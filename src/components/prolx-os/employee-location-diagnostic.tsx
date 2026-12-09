"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Flag,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";
import { submitOfficeLocationReviewRequestAction } from "@/app/dashboard/workspaces/office-actions";
import { useAttendanceLocation } from "@/components/prolx-os/attendance-location-provider";
import { LiveLocationMap } from "@/components/prolx-os/live-location-map";
import type { OfficeGeofence } from "@/components/prolx-os/offline-attendance-panel";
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
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

function formatDistance(meters: number | null): string {
  if (meters == null) return "—";
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km (${meters} m)`;
  return `${meters} m`;
}

function formatTimeAgo(tsMs: number | null): string {
  if (!tsMs) return "No GPS fix yet";
  const sec = Math.max(0, Math.round((Date.now() - tsMs) / 1000));
  if (sec < 5) return "Just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  return new Date(tsMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

const METHOD_LABELS: Record<string, string> = {
  standard_gps: "Standard GPS",
  refined_gps: "Refined Multi-Sample GPS",
  indoor_adaptive: "Adaptive Indoor GPS",
  mobile_verify: "Verified Using Mobile",
  office_qr: "Office QR Challenge",
  network_assisted: "Office Network Assisted",
  hr_verified: "HR Manual Verification",
  none: "Awaiting Verification",
};

export function EmployeeLocationDiagnostic({
  grant,
  offices = [],
  activeAttendanceId = null,
}: {
  grant: WorkspaceGrant;
  offices?: OfficeGeofence[];
  activeAttendanceId?: string | null;
}) {
  const loc = useAttendanceLocation();
  const [mapOpen, setMapOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Review request dialog
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewNotes, setReviewNotes] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  // Mobile verification modal
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileLoading, setMobileLoading] = useState(false);
  const [mobileChallenge, setMobileChallenge] = useState<{
    token: string;
    verifyUrl: string;
    qrDataUrl: string;
    expiresAt: string;
  } | null>(null);

  // Poll mobile challenge status ONLY while the QR modal is open (bounded 3s interval, stops on close or verified)
  useEffect(() => {
    if (!mobileOpen || !mobileChallenge?.token || !loc) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/attendance/mobile-verify?token=${encodeURIComponent(mobileChallenge.token)}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const status = await res.json();
        if (status.status === "verified") {
          clearInterval(timer);
          loc.applyMobileVerification({
            lat: status.lat,
            lng: status.lng,
            accuracyM: status.accuracyM,
            distanceM: status.distanceM,
            officeName: status.officeName,
            freshnessMinutes: 30,
          });
          toast.success(`Mobile verification confirmed inside ${status.officeName}!`);
          setMobileOpen(false);
          setMobileChallenge(null);
        } else if (status.status === "expired") {
          clearInterval(timer);
          toast.error("Mobile verification QR expired. Generate a new code.");
          setMobileChallenge(null);
        }
      } catch {
        // ignore transient network glitches
      }
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [mobileOpen, mobileChallenge?.token, loc]);

  if (!loc) return null;

  const assignedOffice =
    offices.find((o) => o.id === loc.assignedOfficeId) ??
    offices.find((o) => o.active !== false) ??
    null;

  const displayStatus =
    loc.mobileVerifiedUntilMs && Date.now() < loc.mobileVerifiedUntilMs
      ? "Verified Using Mobile"
      : loc.confirmedState === "Inside Office"
        ? "Verified — Inside Office"
        : loc.adaptive?.statusLabel ?? loc.confirmedState;

  const isInside =
    loc.confirmedState === "Inside Office" ||
    displayStatus === "Verified — Inside Office" ||
    displayStatus === "Verified Using Mobile";
  const isOutside =
    loc.confirmedState === "Outside Office" ||
    loc.confirmedState === "Outside Office — Verification Pending";

  const officeLat = assignedOffice ? Number(assignedOffice.latitude) : null;
  const officeLng = assignedOffice ? Number(assignedOffice.longitude) : null;
  const empLat = loc.latestCoords?.lat ?? null;
  const empLng = loc.latestCoords?.lng ?? null;

  const googleMapsOfficeUrl =
    officeLat != null && officeLng != null
      ? `https://www.google.com/maps/search/?api=1&query=${officeLat},${officeLng}`
      : null;
  const googleMapsEmployeeUrl =
    empLat != null && empLng != null
      ? `https://www.google.com/maps/search/?api=1&query=${empLat},${empLng}`
      : null;
  const googleMapsCompareUrl =
    officeLat != null && officeLng != null && empLat != null && empLng != null
      ? `https://www.google.com/maps/dir/?api=1&origin=${empLat},${empLng}&destination=${officeLat},${officeLng}&travelmode=walking`
      : null;

  async function openMobileVerify() {
    setMobileOpen(true);
    setMobileLoading(true);
    try {
      const res = await fetch("/api/attendance/mobile-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          orgId: grant.organization_id,
          officeId: loc?.assignedOfficeId ?? assignedOffice?.id ?? null,
          attendanceId: activeAttendanceId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Could not create mobile verification challenge.");
        setMobileOpen(false);
      } else {
        setMobileChallenge(json);
      }
    } catch {
      toast.error("Network error creating mobile verification QR.");
      setMobileOpen(false);
    } finally {
      setMobileLoading(false);
    }
  }

  async function handleSubmitReview() {
    if (!loc) return;
    setSubmittingReview(true);
    const res = await submitOfficeLocationReviewRequestAction({
      orgId: grant.organization_id,
      officeId: loc.assignedOfficeId,
      officeName: loc.assignedOfficeName ?? loc.nearestOfficeName ?? undefined,
      observedLat: loc.latestCoords?.lat ?? null,
      observedLng: loc.latestCoords?.lng ?? null,
      observedAccuracyMeters: loc.accuracyMeters ?? null,
      observedDistanceMeters: loc.assignedOfficeDistanceMeters ?? loc.distanceMeters ?? null,
      classification: displayStatus,
      reason: reviewNotes.trim() || `Location review requested (${displayStatus})`,
    });
    setSubmittingReview(false);
    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success(res.success ?? "Office location review submitted.");
      setReviewOpen(false);
      setReviewNotes("");
    }
  }

  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              isInside
                ? "bg-emerald-500/15 text-emerald-700"
                : isOutside
                  ? "bg-red-500/15 text-red-700"
                  : "bg-amber-500/15 text-amber-700"
            }`}
          >
            {isInside ? (
              <CheckCircle2 className="h-4.5 w-4.5" />
            ) : isOutside ? (
              <Navigation className="h-4.5 w-4.5" />
            ) : (
              <AlertTriangle className="h-4.5 w-4.5" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-foreground">{displayStatus}</h3>
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                {METHOD_LABELS[loc.verificationMethod] ?? loc.verificationMethod}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {loc.adaptive?.reason ||
                (isInside
                  ? "Your current location is verified within the authorized office geofence."
                  : "If your laptop GPS accuracy is weak indoors, verify quickly with your phone.")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={loc.requestLocationNow}
            disabled={loc.isRetryingLocation}
          >
            {loc.isRetryingLocation ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            )}
            Retry Location
          </Button>
          {!isInside && (
            <Button
              type="button"
              size="sm"
              className="bg-[#008C83] text-white hover:bg-[#00736B]"
              onClick={openMobileVerify}
            >
              <Smartphone className="mr-1.5 h-3.5 w-3.5" />
              Verify Using Mobile
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setMapOpen((v) => !v)}
          >
            <MapIcon className="mr-1.5 h-3.5 w-3.5" />
            {mapOpen ? "Hide Map" : "Live Map"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setReviewOpen(true)}
            className="text-muted-foreground hover:text-foreground"
          >
            <Flag className="mr-1.5 h-3.5 w-3.5" />
            Report Issue
          </Button>
        </div>
      </div>

      {/* Compact Key Metrics */}
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border bg-muted/20 px-3 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Assigned Office</p>
          <p className="mt-0.5 truncate text-xs font-semibold text-foreground">
            {loc.assignedOfficeName ?? assignedOffice?.name ?? "Unassigned"}
          </p>
        </div>
        <div className="rounded-xl border bg-muted/20 px-3 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Distance</p>
          <p className="mt-0.5 text-xs font-semibold tabular-nums text-foreground">
            {formatDistance(loc.assignedOfficeDistanceMeters ?? loc.distanceMeters)}
          </p>
        </div>
        <div className="rounded-xl border bg-muted/20 px-3 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">GPS Uncertainty</p>
          <p className="mt-0.5 text-xs font-semibold tabular-nums text-foreground">
            {loc.accuracyMeters != null ? `±${loc.accuracyMeters} m` : "—"}
          </p>
        </div>
        <div className="rounded-xl border bg-muted/20 px-3 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Last Observation</p>
          <p className="mt-0.5 text-xs font-semibold text-foreground">
            {formatTimeAgo(loc.lastVerifiedAtMs)}
          </p>
        </div>
      </div>

      {/* Expandable Live Location Map */}
      {mapOpen && officeLat != null && officeLng != null && (
        <div className="mt-3 space-y-2.5">
          <LiveLocationMap
            officeLat={officeLat}
            officeLng={officeLng}
            officeName={assignedOffice?.name ?? loc.assignedOfficeName ?? "Office"}
            entryRadiusM={loc.effectiveEntryRadiusMeters}
            exitRadiusM={loc.effectiveExitRadiusMeters}
            employeeLat={loc.filteredCoords?.lat ?? empLat}
            employeeLng={loc.filteredCoords?.lng ?? empLng}
            employeeAccuracyM={loc.accuracyMeters}
            distanceMeters={loc.assignedOfficeDistanceMeters ?? loc.distanceMeters}
          />
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {googleMapsOfficeUrl && (
              <a
                href={googleMapsOfficeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium text-foreground hover:bg-muted"
              >
                <MapPin className="h-3.5 w-3.5 text-[#008C83]" />
                Open Office in Google Maps
                <ExternalLink className="h-3 w-3 text-muted-foreground" />
              </a>
            )}
            {googleMapsEmployeeUrl && (
              <a
                href={googleMapsEmployeeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium text-foreground hover:bg-muted"
              >
                <Navigation className="h-3.5 w-3.5 text-blue-600" />
                Open My Observed Location
                <ExternalLink className="h-3 w-3 text-muted-foreground" />
              </a>
            )}
            {googleMapsCompareUrl && (
              <a
                href={googleMapsCompareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-medium text-foreground hover:bg-muted"
              >
                Compare Office &amp; Employee Location
                <ExternalLink className="h-3 w-3 text-muted-foreground" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Expandable Technical Diagnostics */}
      <div className="mt-2.5 border-t pt-2">
        <button
          type="button"
          onClick={() => setAdvancedOpen((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
        >
          {advancedOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {advancedOpen ? "Hide technical diagnostics" : "Show technical diagnostics"}
        </button>

        {advancedOpen && (
          <div className="mt-2 grid gap-2 rounded-xl bg-muted/30 p-3 text-[11px] text-muted-foreground sm:grid-cols-3">
            <div>
              <span className="font-semibold text-foreground">Raw GPS:</span>{" "}
              {loc.latestCoords ? `${loc.latestCoords.lat.toFixed(6)}, ${loc.latestCoords.lng.toFixed(6)}` : "—"}
            </div>
            <div>
              <span className="font-semibold text-foreground">Geofence Envelope:</span>{" "}
              {loc.adaptive
                ? `Upper ${loc.adaptive.upperBoundMeters}m / Entry ${loc.effectiveEntryRadiusMeters}m / Exit ${loc.effectiveExitRadiusMeters}m`
                : `Entry ${loc.effectiveEntryRadiusMeters}m / Exit ${loc.effectiveExitRadiusMeters}m`}
            </div>
            <div>
              <span className="font-semibold text-foreground">Adaptive Level &amp; Sync:</span>{" "}
              Level {loc.adaptive?.level ?? "—"} · Config v{loc.officeConfigVersion} · {loc.syncStatus}
            </div>
          </div>
        )}
      </div>

      {/* Verify Using Mobile Dialog */}
      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-[#008C83]" />
              Verify Office Presence Using Mobile
            </DialogTitle>
            <DialogDescription>
              Scan this single-use QR code with your phone while signed in to your Prolx account. Your phone&apos;s high-accuracy GPS will verify your office presence and sync automatically to this laptop.
            </DialogDescription>
          </DialogHeader>

          {mobileLoading ? (
            <div className="flex flex-col items-center justify-center py-8 text-xs text-muted-foreground">
              <Loader2 className="mb-2 h-6 w-6 animate-spin text-[#008C83]" />
              Generating short-lived signed verification challenge…
            </div>
          ) : mobileChallenge ? (
            <div className="space-y-3 text-center">
              <div className="mx-auto inline-block rounded-2xl border bg-white p-3 shadow-xs">
                <img
                  src={mobileChallenge.qrDataUrl}
                  alt="Mobile Verification QR Code"
                  className="h-52 w-52"
                />
              </div>
              <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="h-4 w-4 text-[#008C83]" />
                Waiting for your mobile verification… (expires in 5 min)
              </p>
              <div className="rounded-lg border bg-muted/30 p-2 text-left text-[11px] break-all text-muted-foreground">
                {mobileChallenge.verifyUrl}
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setMobileOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Request Office Location Review Dialog */}
      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Request Office Location Review</DialogTitle>
            <DialogDescription>
              Report inaccurate office coordinates or indoor GPS interference to HR/Admin. This never modifies the official geofence directly.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground space-y-1">
              <p><strong>Office:</strong> {loc.assignedOfficeName ?? assignedOffice?.name ?? "Unassigned"}</p>
              <p><strong>Observed Distance:</strong> {formatDistance(loc.assignedOfficeDistanceMeters ?? loc.distanceMeters)}</p>
              <p><strong>GPS Uncertainty:</strong> {loc.accuracyMeters != null ? `±${loc.accuracyMeters}m` : "Unavailable"}</p>
            </div>
            <div>
              <Label htmlFor="loc-review-notes">Additional Notes (Optional)</Label>
              <Textarea
                id="loc-review-notes"
                rows={3}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="e.g., Sitting inside IT Park AUST Room 2 on laptop Wi-Fi."
                className="mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReviewOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSubmitReview}
              disabled={submittingReview}
              className="bg-[#008C83] text-white hover:bg-[#00736B]"
            >
              {submittingReview && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Submit Review Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
