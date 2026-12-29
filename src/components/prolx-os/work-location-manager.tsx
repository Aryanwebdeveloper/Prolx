"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  Compass,
  ExternalLink,
  Flag,
  History,
  Home,
  Loader2,
  LocateFixed,
  MapPin,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  TestTube2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { mutateWorkspace, type MutationState } from "@/app/dashboard/workspaces/actions";
import {
  resolveOfficeLocationReviewAction,
  saveOfficeConfigurationAction,
  toggleOfficeStatusAction,
  type ManagedOfficeRecord,
  type OfficeAuditHistoryItem,
  type OfficeLocationReviewReport,
  type OfficesManagementBundle,
} from "@/app/dashboard/workspaces/office-actions";
import { Choice, Field, labelStatus } from "@/components/prolx-os/records";
import { LiveLocationMap } from "@/components/prolx-os/live-location-map";
import { EmptyState, StatusBadge } from "@/components/prolx-os/ui-primitives";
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
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_ENTRY_RADIUS_M,
  DEFAULT_EXIT_RADIUS_M,
  DEFAULT_MAX_GPS_ACCURACY_M,
  ENTRY_CONFIRMATION_SECONDS,
  EXIT_CONFIRMATION_SECONDS,
  OFFICE_CONFIG_BROADCAST_CHANNEL,
} from "@/lib/prolx-os/attendance-config";
import { evaluateGeofence, validateOfficeGeofenceInput } from "@/lib/prolx-os/geofence";
import type { WorkspaceGrant } from "@/lib/prolx-os/workspaces";

export type WorkLocationRequestRow = {
  id: string;
  profile_id: string;
  employee: string;
  location_type: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy_m: number | null;
  starts_on: string;
  ends_on: string | null;
  reason: string;
  status: string;
  review_note: string | null;
  created_at: string;
};

type CapturedSample = {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestampMs: number;
};

type TestResult = {
  distanceMeters: number;
  accuracyMeters: number;
  classificationLabel: string;
  tone: "inside" | "uncertain" | "outside";
  detail: string;
};

const initialState: MutationState = {};

function broadcastOfficeConfigChange(orgId: string) {
  if (typeof window !== "undefined" && "BroadcastChannel" in window) {
    try {
      const bc = new BroadcastChannel(OFFICE_CONFIG_BROADCAST_CHANNEL);
      bc.postMessage({ orgId, updatedAt: Date.now() });
      bc.close();
    } catch {
      // Ignore if BroadcastChannel unavailable
    }
  }
}

function buildOsmEmbedUrl(lat: number, lng: number): string {
  const delta = 0.0035;
  const bbox = `${(lng - delta).toFixed(6)},${(lat - delta).toFixed(6)},${(lng + delta).toFixed(6)},${(lat + delta).toFixed(6)}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat.toFixed(6)}%2C${lng.toFixed(6)}`;
}

function formatAuditTime(iso: string) {
  return new Intl.DateTimeFormat("en-PK", {
    timeZone: "Asia/Karachi",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function OfficeLocationsManager({
  grant,
  bundle,
  canManage,
}: {
  grant: WorkspaceGrant;
  bundle: OfficesManagementBundle;
  canManage: boolean;
}) {
  const router = useRouter();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingOffice, setEditingOffice] = useState<ManagedOfficeRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Office configuration form fields
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [latStr, setLatStr] = useState("");
  const [lngStr, setLngStr] = useState("");
  const [entryRadius, setEntryRadius] = useState(DEFAULT_ENTRY_RADIUS_M);
  const [exitRadius, setExitRadius] = useState(DEFAULT_EXIT_RADIUS_M);
  const [gpsAccuracy, setGpsAccuracy] = useState(DEFAULT_MAX_GPS_ACCURACY_M);
  const [entryConfirmSec, setEntryConfirmSec] = useState(
    bundle.policyDefaults.entry_confirmation_seconds || ENTRY_CONFIRMATION_SECONDS
  );
  const [exitConfirmSec, setExitConfirmSec] = useState(
    bundle.policyDefaults.exit_confirmation_seconds || EXIT_CONFIRMATION_SECONDS
  );
  const [isActive, setIsActive] = useState(true);
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>([]);
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>([]);
  const [confirmOfficialUpdate, setConfirmOfficialUpdate] = useState(false);
  const [allowLowAccuracySave, setAllowLowAccuracySave] = useState(false);

  // Multi-sample GPS capture & live test state
  const [capturing, setCapturing] = useState(false);
  const [samples, setSamples] = useState<CapturedSample[]>([]);
  const [capturedAccuracy, setCapturedAccuracy] = useState<number | null>(null);
  const [captureMessage, setCaptureMessage] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  function openCreateOffice() {
    setEditingOffice(null);
    setName("");
    setAddress("");
    setLatStr("");
    setLngStr("");
    setEntryRadius(bundle.policyDefaults.entry_radius_m || DEFAULT_ENTRY_RADIUS_M);
    setExitRadius(bundle.policyDefaults.exit_radius_m || DEFAULT_EXIT_RADIUS_M);
    setGpsAccuracy(bundle.policyDefaults.gps_accuracy_m || DEFAULT_MAX_GPS_ACCURACY_M);
    setEntryConfirmSec(
      bundle.policyDefaults.entry_confirmation_seconds <= 30
        ? bundle.policyDefaults.entry_confirmation_seconds
        : ENTRY_CONFIRMATION_SECONDS
    );
    setExitConfirmSec(
      bundle.policyDefaults.exit_confirmation_seconds <= 90
        ? bundle.policyDefaults.exit_confirmation_seconds
        : EXIT_CONFIRMATION_SECONDS
    );
    setIsActive(true);
    setSelectedDeptIds([]);
    setSelectedProfileIds([]);
    setConfirmOfficialUpdate(false);
    setAllowLowAccuracySave(false);
    setSamples([]);
    setCapturedAccuracy(null);
    setCaptureMessage(null);
    setTestResult(null);
    setEditorOpen(true);
  }

  function openEditOffice(office: ManagedOfficeRecord) {
    setEditingOffice(office);
    setName(office.name);
    setAddress(office.address ?? "");
    setLatStr(office.latitude !== null ? office.latitude.toFixed(6) : "");
    setLngStr(office.longitude !== null ? office.longitude.toFixed(6) : "");
    setEntryRadius(office.entry_radius_m || DEFAULT_ENTRY_RADIUS_M);
    setExitRadius(office.exit_radius_m || DEFAULT_EXIT_RADIUS_M);
    setGpsAccuracy(office.gps_accuracy_m || DEFAULT_MAX_GPS_ACCURACY_M);
    setEntryConfirmSec(bundle.policyDefaults.entry_confirmation_seconds || ENTRY_CONFIRMATION_SECONDS);
    setExitConfirmSec(bundle.policyDefaults.exit_confirmation_seconds || EXIT_CONFIRMATION_SECONDS);
    setIsActive(office.active);
    setSelectedDeptIds([]);
    setSelectedProfileIds(office.assigned_employee_ids ?? []);
    setConfirmOfficialUpdate(false);
    setAllowLowAccuracySave(false);
    setSamples([]);
    setCapturedAccuracy(null);
    setCaptureMessage(null);
    setTestResult(null);
    setEditorOpen(true);
  }

  const parsedLat = latStr.trim() !== "" ? Number(latStr) : null;
  const parsedLng = lngStr.trim() !== "" ? Number(lngStr) : null;

  const liveValidation = useMemo(
    () =>
      validateOfficeGeofenceInput({
        latitude: parsedLat,
        longitude: parsedLng,
        entryRadiusMeters: entryRadius,
        exitRadiusMeters: exitRadius,
        gpsAccuracyMeters: gpsAccuracy,
        entryConfirmationSeconds: entryConfirmSec,
        exitConfirmationSeconds: exitConfirmSec,
        capturedAccuracyMeters: capturedAccuracy,
        allowLowAccuracySave,
      }),
    [
      parsedLat,
      parsedLng,
      entryRadius,
      exitRadius,
      gpsAccuracy,
      entryConfirmSec,
      exitConfirmSec,
      capturedAccuracy,
      allowLowAccuracySave,
    ]
  );

  function swapLatLng() {
    const prevLat = latStr;
    setLatStr(lngStr);
    setLngStr(prevLat);
    setTestResult(null);
  }

  /**
   * Collects up to 3 fresh high-accuracy GPS observations to compute reliable office coordinates
   * and displays reported accuracy before saving.
   */
  async function captureMultiSampleGps() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setCaptureMessage("Browser geolocation is unavailable on this device. Enter verified coordinates manually.");
      return;
    }

    setCapturing(true);
    setSamples([]);
    setTestResult(null);
    setCaptureMessage("Collecting fresh GPS observations (stand physically inside the office)...");

    const collected: CapturedSample[] = [];
    const getOneSample = () =>
      new Promise<CapturedSample>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
              timestampMs: pos.timestamp || Date.now(),
            }),
          (err) => reject(err),
          { enableHighAccuracy: true, timeout: 9000, maximumAge: 0 }
        );
      });

    try {
      for (let i = 0; i < 3; i++) {
        setCaptureMessage(`Acquiring fresh GPS sample ${i + 1} of 3...`);
        const s = await getOneSample();
        collected.push(s);
        setSamples([...collected]);
        // Short stop if accuracy is already pin-sharp (<= 20m) after >=2 samples
        if (collected.length >= 2 && s.accuracy <= 20) break;
        if (i < 2) await new Promise((r) => setTimeout(r, 1200));
      }

      // Compute inverse-variance (1 / accuracy^2) weighted average of collected fresh observations
      let weightSum = 0;
      let latWeighted = 0;
      let lngWeighted = 0;
      let bestAcc = Infinity;

      for (const s of collected) {
        const safeAcc = Math.max(3, s.accuracy);
        const w = 1 / (safeAcc * safeAcc);
        weightSum += w;
        latWeighted += s.latitude * w;
        lngWeighted += s.longitude * w;
        if (s.accuracy < bestAcc) bestAcc = s.accuracy;
      }

      const finalLat = latWeighted / weightSum;
      const finalLng = lngWeighted / weightSum;
      const roundedAcc = Math.round(bestAcc);

      setLatStr(finalLat.toFixed(6));
      setLngStr(finalLng.toFixed(6));
      setCapturedAccuracy(roundedAcc);
      setAllowLowAccuracySave(false);

      if (roundedAcc <= gpsAccuracy) {
        setCaptureMessage(
          `Captured ${collected.length} fresh GPS observation(s) — best accuracy ±${roundedAcc}m (high reliability).`
        );
      } else {
        setCaptureMessage(
          `Captured ${collected.length} observation(s) with ±${roundedAcc}m accuracy (above ±${gpsAccuracy}m threshold). Move closer to a window/door and click Recapture Coordinates before saving.`
        );
      }
    } catch (err: any) {
      if (collected.length > 0) {
        const best = [...collected].sort((a, b) => a.accuracy - b.accuracy)[0];
        const roundedAcc = Math.round(best.accuracy);
        setLatStr(best.latitude.toFixed(6));
        setLngStr(best.longitude.toFixed(6));
        setCapturedAccuracy(roundedAcc);
        setCaptureMessage(`Captured ${collected.length} partial observation(s) (±${roundedAcc}m accuracy).`);
      } else {
        setCaptureMessage(
          `GPS capture failed (${err?.message || "Permission denied or timeout"}). Enable browser location permission or enter verified coordinates.`
        );
      }
    } finally {
      setCapturing(false);
    }
  }

  function testOfficeLocationNow() {
    if (parsedLat === null || parsedLng === null || !Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      toast.error("Enter or capture valid latitude and longitude first.");
      return;
    }
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast.error("Browser geolocation is unavailable on this device.");
      return;
    }

    setTesting(true);
    setTestResult(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setTesting(false);
        const ev = evaluateGeofence(
          {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy,
            timestampMs: pos.timestamp || Date.now(),
          },
          [
            {
              id: editingOffice?.id ?? "test-office",
              name: name.trim() || "Configured Office",
              location_type: "office",
              latitude: parsedLat,
              longitude: parsedLng,
              entry_radius_m: entryRadius,
              exit_radius_m: exitRadius,
              gps_accuracy_m: gpsAccuracy,
              active: true,
            },
          ],
          {
            entry_radius_m: entryRadius,
            exit_radius_m: exitRadius,
            gps_accuracy_m: gpsAccuracy,
          }
        );

        const dist = ev.distanceMeters ?? 0;
        const acc = ev.accuracyMeters;

        if (ev.classification === "strong_inside") {
          setTestResult({
            distanceMeters: dist,
            accuracyMeters: acc,
            classificationLabel: "Inside Office (Verified)",
            tone: "inside",
            detail: `Your device is ${dist}m from this office pin (±${acc}m accuracy, within ${entryRadius}m entry radius). Employees here will verify as Inside Office.`,
          });
        } else if (ev.classification === "low_accuracy" || ev.classification === "distant_outside_low_accuracy") {
          setTestResult({
            distanceMeters: dist,
            accuracyMeters: acc,
            classificationLabel: "Location Unverified (Low GPS Accuracy)",
            tone: "uncertain",
            detail: `Distance is ${dist.toLocaleString()}m, but current device GPS uncertainty (±${acc}m) exceeds the ±${gpsAccuracy}m threshold. System safely classifies as Location Unverified rather than false Outside Office.`,
          });
        } else if (ev.classification === "boundary_uncertain") {
          setTestResult({
            distanceMeters: dist,
            accuracyMeters: acc,
            classificationLabel: "Boundary / Rechecking",
            tone: "uncertain",
            detail: `Distance is ${dist}m (±${acc}m accuracy), near the ${entryRadius}m–${exitRadius}m hysteresis boundary. Consider increasing entry radius if you are still inside the building.`,
          });
        } else {
          setTestResult({
            distanceMeters: dist,
            accuracyMeters: acc,
            classificationLabel: "Outside Office",
            tone: "outside",
            detail: `Your device is ${dist.toLocaleString()}m away (±${acc}m accuracy), outside the ${exitRadius}m exit geofence. If you are physically inside the office right now, click "Use Current GPS Location" to capture the real coordinates.`,
          });
        }
      },
      (err) => {
        setTesting(false);
        toast.error(`Location test failed: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  async function handleSaveOffice(e: React.FormEvent) {
    e.preventDefault();
    if(parsedLat==null||parsedLng==null||Math.abs(parsedLat)>90||Math.abs(parsedLng)>180 || !window.confirm("Save "+name+" at "+parsedLat+", "+parsedLng+" with the displayed coverage?"))return;
    if (parsedLat === null || parsedLng === null) {
      toast.error("Valid latitude and longitude are required.");
      return;
    }

    setSaving(true);
    const res = await saveOfficeConfigurationAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      officeId: editingOffice?.id ?? null,
      name,
      address: address || null,
      latitude: parsedLat,
      longitude: parsedLng,
      entryRadiusMeters: entryRadius,
      exitRadiusMeters: exitRadius,
      gpsAccuracyMeters: gpsAccuracy,
      entryConfirmationSeconds: entryConfirmSec,
      exitConfirmationSeconds: exitConfirmSec,
      active: isActive,
      capturedAccuracyMeters: capturedAccuracy,
      sampleCount: samples.length || undefined,
      allowLowAccuracySave,
      confirmOfficialUpdate: editingOffice ? confirmOfficialUpdate : true,
      assignedDepartmentIds: selectedDeptIds,
      assignedProfileIds: selectedProfileIds,
    });
    setSaving(false);

    if (res.error) {
      toast.error(res.error);
      return;
    }

    toast.success(res.success ?? "Office configuration saved.");
    broadcastOfficeConfigChange(grant.organization_id);
    setEditorOpen(false);
    router.refresh();
  }

  async function handleToggleStatus(office: ManagedOfficeRecord) {
    setTogglingId(office.id);
    const res = await toggleOfficeStatusAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      officeId: office.id,
      active: !office.active,
    });
    setTogglingId(null);
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Office status updated.");
      broadcastOfficeConfigChange(grant.organization_id);
      router.refresh();
    }
  }

  async function handleResolveReport(report: OfficeLocationReviewReport) {
    const res = await resolveOfficeLocationReviewAction({
      orgId: grant.organization_id,
      workspace: grant.workspace,
      reviewAuditId: report.id,
      officeId: report.office_id,
      officeName: report.office_name,
      resolutionNote: "Reviewed and verified office geofence settings.",
    });
    if (res.error) toast.error(res.error);
    else {
      toast.success(res.success ?? "Marked resolved.");
      router.refresh();
    }
  }

  const pendingReports = bundle.reviewReports.filter((r) => !r.resolved);
  const validMapCoords =
    parsedLat !== null &&
    parsedLng !== null &&
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    Math.abs(parsedLat) <= 90 &&
    Math.abs(parsedLng) <= 180;

  return (
    <section className="space-y-5">
      {/* Header Card */}
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <MapPin size={18} className="text-[#008C83]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-foreground">
              Offices &amp; Work Locations Geofence Configuration
            </h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Authoritative office GPS coordinates, circular hysteresis radii ({bundle.policyDefaults.entry_radius_m}m entry /{" "}
            {bundle.policyDefaults.exit_radius_m}m exit), fast confirmation ({bundle.policyDefaults.entry_confirmation_seconds}s entry /{" "}
            {bundle.policyDefaults.exit_confirmation_seconds}s exit), employee assignments, and audit trail.
          </p>
        </div>

        {canManage && (
          <Button
            type="button"
            size="sm"
            onClick={openCreateOffice}
            className="bg-[#008C83] text-white hover:bg-[#00736B]"
          >
            <Plus size={14} className="mr-1.5" aria-hidden="true" />
            Create New Office
          </Button>
        )}
      </div>

      {/* Pending Employee Office Location Review Reports */}
      {canManage && pendingReports.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 dark:border-amber-800 dark:bg-amber-950/30 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-950 dark:text-amber-200">
            <Flag size={15} className="text-amber-600" />
            <span>Employee Office Location Review Requests ({pendingReports.length})</span>
          </div>
          <div className="divide-y divide-amber-200/70 rounded-lg border border-amber-200 bg-background">
            {pendingReports.map((rep) => {
              const matchedOffice = bundle.offices.find((o) => o.id === rep.office_id) ?? bundle.offices[0] ?? null;
              return (
                <div key={rep.id} className="flex flex-col gap-2 p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-foreground">
                      {rep.reporter_name} · <span className="text-[#008C83]">{rep.office_name}</span>
                    </p>
                    <p className="text-muted-foreground">&ldquo;{rep.reason}&rdquo;</p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {rep.observed_lat !== null && rep.observed_lng !== null
                        ? `Employee observed GPS: ${rep.observed_lat.toFixed(6)}, ${rep.observed_lng.toFixed(6)}`
                        : "GPS coordinates not attached"}
                      {rep.observed_distance_m !== null ? ` · Distance: ${Math.round(rep.observed_distance_m).toLocaleString()}m` : ""}
                      {rep.observed_accuracy_m !== null ? ` · Accuracy: ±${Math.round(rep.observed_accuracy_m)}m` : ""}
                      {` · ${formatAuditTime(rep.created_at)}`}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {matchedOffice && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openEditOffice(matchedOffice)}
                        className="h-8 text-xs"
                      >
                        <Pencil size={12} className="mr-1" />
                        Inspect Office
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => handleResolveReport(rep)}
                      className="h-8 text-xs text-emerald-700"
                    >
                      <CheckCircle2 size={13} className="mr-1" />
                      Mark Reviewed
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Offices Grid / Table */}
      {bundle.offices.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No offices configured yet"
          description="Create your primary office location and capture its verified GPS coordinates."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {bundle.offices.map((office) => {
            const hasCoords = office.latitude !== null && office.longitude !== null;
            return (
              <div
                key={office.id}
                className="flex flex-col justify-between rounded-2xl border bg-card p-5 shadow-sm"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-foreground">{office.name}</h3>
                        <StatusBadge
                          status={office.active ? "active" : "archived"}
                          label={office.active ? "Active" : "Inactive"}
                        />
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {office.address || "No street address specified"}
                      </p>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openEditOffice(office)}
                        >
                          <Pencil size={13} className="mr-1.5 text-[#008C83]" />
                          Edit Office
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          disabled={togglingId === office.id}
                          onClick={() => handleToggleStatus(office)}
                          aria-label={office.active ? `Deactivate ${office.name}` : `Activate ${office.name}`}
                          title={office.active ? "Deactivate office" : "Activate office"}
                        >
                          <Power
                            size={15}
                            className={office.active ? "text-emerald-600" : "text-muted-foreground"}
                          />
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted/30 p-3 text-xs sm:grid-cols-4">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Coordinates</p>
                      <p className="mt-0.5 font-mono font-semibold text-foreground">
                        {hasCoords
                          ? `${office.latitude!.toFixed(5)}, ${office.longitude!.toFixed(5)}`
                          : "Unset"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Entry / Exit Radius</p>
                      <p className="mt-0.5 font-mono font-semibold text-foreground">
                        {office.entry_radius_m}m / {office.exit_radius_m}m
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Max GPS Uncertainty</p>
                      <p className="mt-0.5 font-mono font-semibold text-foreground">
                        ±{office.gps_accuracy_m}m
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Assigned Staff</p>
                      <p className="mt-0.5 font-semibold text-foreground">
                        {office.assigned_employee_count > 0
                          ? `${office.assigned_employee_count} assigned`
                          : "All org staff"}
                      </p>
                    </div>
                  </div>
                </div>

                {hasCoords && (
                  <div className="mt-3 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                    <span>
                      Confirmations: {bundle.policyDefaults.entry_confirmation_seconds}s entry /{" "}
                      {bundle.policyDefaults.exit_confirmation_seconds}s exit
                    </span>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${office.latitude}&mlon=${office.longitude}#map=18/${office.latitude}/${office.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#008C83] hover:underline"
                    >
                      Verify on Map
                      <ExternalLink size={12} />
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Office Coordinate & Geofence Audit History */}
      {canManage && bundle.auditHistory.length > 0 && (
        <details className="rounded-xl border bg-card p-4 shadow-sm">
          <summary className="flex cursor-pointer items-center justify-between text-sm font-semibold text-foreground">
            <span className="inline-flex items-center gap-2">
              <History size={16} className="text-[#008C83]" />
              Official Office Coordinates Audit History ({bundle.auditHistory.length})
            </span>
            <span className="text-xs font-normal text-muted-foreground">Click to expand / collapse</span>
          </summary>

          <div className="mt-3 overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b bg-muted/40 text-[11px] font-semibold uppercase text-muted-foreground">
                  <th className="px-3 py-2">Effective Timestamp</th>
                  <th className="px-3 py-2">Office</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Previous Coordinates &amp; Radius</th>
                  <th className="px-3 py-2">New Coordinates &amp; Radius</th>
                  <th className="px-3 py-2">Administrator</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {bundle.auditHistory.slice(0, 20).map((item) => {
                  const prev = (item.changes?.previous ?? null) as Record<string, unknown> | null;
                  const next = (item.changes?.new ?? null) as Record<string, unknown> | null;
                  return (
                    <tr key={item.id}>
                      <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                        {formatAuditTime(item.created_at)}
                      </td>
                      <td className="px-3 py-2 font-medium text-foreground">{item.office_name}</td>
                      <td className="px-3 py-2">
                        <StatusBadge status="active" label={labelStatus(item.action)} />
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-muted-foreground">
                        {prev && prev.latitude != null && prev.longitude != null
                          ? `${Number(prev.latitude).toFixed(6)}, ${Number(prev.longitude).toFixed(6)} (${prev.entry_radius_m ?? "—"}m/${prev.exit_radius_m ?? "—"}m)`
                          : "—"}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-foreground">
                        {next && next.latitude != null && next.longitude != null
                          ? `${Number(next.latitude).toFixed(6)}, ${Number(next.longitude).toFixed(6)} (${next.entry_radius_m ?? "—"}m/${next.exit_radius_m ?? "—"}m)`
                          : item.changes?.name
                            ? String(item.changes.name)
                            : "—"}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {item.actor_name}
                        {item.actor_email ? ` (${item.actor_email})` : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {/* Create / Edit Office Slide-Over Sheet */}
      <Sheet open={editorOpen} onOpenChange={setEditorOpen}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader className="border-b pb-4">
            <SheetTitle>
              {editingOffice ? `Edit Office — ${editingOffice.name}` : "Create New Office Location"}
            </SheetTitle>
            <SheetDescription>
              Stand physically inside the office to capture multiple fresh GPS observations, preview the map pin, test
              distance classification, and assign departments or staff.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleSaveOffice} className="mt-5 space-y-5 pb-8">
            {/* Basic Info & Active Toggle */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="off-name">Office Name *</Label>
                <Input
                  id="off-name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. IT Park AUST Havelian"
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="off-addr">Street / Building Address</Label>
                <Input
                  id="off-addr"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. Room No 2, Havelian IT Park, Abbottabad"
                  className="mt-1"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border bg-muted/20 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-foreground">Active Office Status</p>
                <p className="text-xs text-muted-foreground">
                  Inactive offices are preserved for historical attendance evidence but excluded from live geofencing.
                </p>
              </div>
              <Switch checked={isActive} onCheckedChange={setIsActive} />
            </div>

            {/* Multi-Observation GPS Capture Bar */}
            <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Compass size={16} className="text-[#008C83]" />
                  <span>Physical Office GPS Capture (Multi-Observation)</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={capturing}
                    onClick={captureMultiSampleGps}
                  >
                    {capturing ? (
                      <Loader2 size={14} className="mr-1.5 animate-spin text-[#008C83]" />
                    ) : (
                      <LocateFixed size={14} className="mr-1.5 text-[#008C83]" />
                    )}
                    {samples.length > 0 ? "Recapture Coordinates" : "Use Current GPS Location"}
                  </Button>
                  {latStr && lngStr && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={swapLatLng}
                      title="Swap Latitude and Longitude"
                      className="text-xs"
                    >
                      <ArrowLeftRight size={13} className="mr-1" />
                      Swap Lat/Lng
                    </Button>
                  )}
                </div>
              </div>

              {captureMessage && (
                <p className="text-xs text-muted-foreground">{captureMessage}</p>
              )}

              {samples.length > 0 && (
                <div className="grid gap-1.5 rounded-lg border bg-background p-2.5 text-[11px] font-mono">
                  {samples.map((s, idx) => (
                    <div key={`${s.timestampMs}-${idx}`} className="flex items-center justify-between">
                      <span className="text-muted-foreground">Observation #{idx + 1}:</span>
                      <span>
                        {s.latitude.toFixed(6)}, {s.longitude.toFixed(6)} (±{Math.round(s.accuracy)}m)
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="off-lat">Latitude (-90 to 90) *</Label>
                  <Input
                    id="off-lat"
                    type="number"
                    step="0.000001"
                    required
                    value={latStr}
                    onChange={(e) => {
                      setLatStr(e.target.value);
                      setCapturedAccuracy(null);
                      setTestResult(null);
                    }}
                    placeholder="34.044250"
                    className="mt-1 font-mono"
                  />
                </div>
                <div>
                  <Label htmlFor="off-lng">Longitude (-180 to 180) *</Label>
                  <Input
                    id="off-lng"
                    type="number"
                    step="0.000001"
                    required
                    value={lngStr}
                    onChange={(e) => {
                      setLngStr(e.target.value);
                      setCapturedAccuracy(null);
                      setTestResult(null);
                    }}
                    placeholder="73.128120"
                    className="mt-1 font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Map Preview */}
            {validMapCoords && (
              <div className="overflow-hidden rounded-xl border bg-background">
                <div className="flex items-center justify-between border-b bg-muted/30 px-3 py-2 text-xs">
                  <span className="font-medium text-foreground">
                    Map Preview ({parsedLat!.toFixed(6)}, {parsedLng!.toFixed(6)})
                  </span>
                  <div className="flex items-center gap-3">
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${parsedLat},${parsedLng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#008C83] hover:underline"
                    >
                      Google Maps <ExternalLink size={11} />
                    </a>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${parsedLat}&mlon=${parsedLng}#map=18/${parsedLat}/${parsedLng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#008C83] hover:underline"
                    >
                      OpenStreetMap <ExternalLink size={11} />
                    </a>
                  </div>
                </div>
                <LiveLocationMap
                  officeLat={parsedLat!}
                  officeLng={parsedLng!}
                  officeName={name.trim() || "Office"}
                  entryRadiusM={entryRadius || 150}
                  exitRadiusM={exitRadius || 200}
                  interactiveOfficePicker
                  onPickOfficeCoords={(pickedLat, pickedLng) => {
                    setLatStr(String(pickedLat));
                    setLngStr(String(pickedLng));
                  }}
                  height={240}
                />
              </div>
            )}

            {/* Geofence Radii, GPS Accuracy & Fast Confirmation Timings */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="off-entry-r">Entry Radius (metres) *</Label>
                <Input
                  id="off-entry-r"
                  type="number"
                  min={25}
                  max={2000}
                  required
                  value={entryRadius}
                  onChange={(e) => setEntryRadius(Number(e.target.value) || 0)}
                  className="mt-1"
                />
                <p className="mt-0.5 text-[11px] text-muted-foreground">Recommended: 150m</p>
              </div>
              <div>
                <Label htmlFor="off-exit-r">Exit Radius (metres) *</Label>
                <Input
                  id="off-exit-r"
                  type="number"
                  min={40}
                  max={3000}
                  required
                  value={exitRadius}
                  onChange={(e) => setExitRadius(Number(e.target.value) || 0)}
                  className="mt-1"
                />
                <p className="mt-0.5 text-[11px] text-muted-foreground">Recommended: 200m (&gt; entry)</p>
              </div>
              <div>
                <Label htmlFor="off-acc">GPS Accuracy Threshold (m) *</Label>
                <Input
                  id="off-acc"
                  type="number"
                  min={10}
                  max={500}
                  required
                  value={gpsAccuracy}
                  onChange={(e) => setGpsAccuracy(Number(e.target.value) || 0)}
                  className="mt-1"
                />
                <p className="mt-0.5 text-[11px] text-muted-foreground">Default: ±50m</p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="off-entry-sec">Entry Confirmation Duration (seconds) *</Label>
                <Input
                  id="off-entry-sec"
                  type="number"
                  min={5}
                  max={600}
                  required
                  value={entryConfirmSec}
                  onChange={(e) => setEntryConfirmSec(Number(e.target.value) || 10)}
                  className="mt-1"
                />
                <p className="mt-0.5 text-[11px] text-muted-foreground">Fast default: 10s (with ≥2 fresh samples)</p>
              </div>
              <div>
                <Label htmlFor="off-exit-sec">Exit Confirmation Duration (seconds) *</Label>
                <Input
                  id="off-exit-sec"
                  type="number"
                  min={10}
                  max={900}
                  required
                  value={exitConfirmSec}
                  onChange={(e) => setExitConfirmSec(Number(e.target.value) || 60)}
                  className="mt-1"
                />
                <p className="mt-0.5 text-[11px] text-muted-foreground">Recommended default: 60s</p>
              </div>
            </div>

            {/* Test Office Location Button & Live Diagnostic Output */}
            <div className="rounded-xl border bg-muted/20 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-foreground">Physical Geofence Verification Test</p>
                  <p className="text-[11px] text-muted-foreground">
                    Test your current device position against the coordinates and radii above before saving.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={testing || !validMapCoords}
                  onClick={testOfficeLocationNow}
                >
                  {testing ? (
                    <Loader2 size={14} className="mr-1.5 animate-spin text-[#008C83]" />
                  ) : (
                    <TestTube2 size={14} className="mr-1.5 text-[#008C83]" />
                  )}
                  Test Office Location
                </Button>
              </div>

              {testResult && (
                <div
                  className={`rounded-lg border p-3 text-xs ${
                    testResult.tone === "inside"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                      : testResult.tone === "uncertain"
                        ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                        : "border-red-300 bg-red-50 text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
                  }`}
                >
                  <p className="font-semibold">
                    {testResult.classificationLabel} · {testResult.distanceMeters.toLocaleString()}m away · ±
                    {testResult.accuracyMeters}m GPS
                  </p>
                  <p className="mt-1 opacity-90">{testResult.detail}</p>
                </div>
              )}
            </div>

            {/* Department & Employee Assignments */}
            <div className="space-y-3 rounded-xl border p-4">
              <div className="flex items-center gap-2">
                <Users size={15} className="text-[#008C83]" />
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-foreground">
                    Department &amp; Employee Office Assignments
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Select departments to bulk-assign their members and/or check individual employees assigned to this office.
                  </p>
                </div>
              </div>

              {bundle.departments.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-medium text-foreground">Assign Entire Departments</p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {bundle.departments.map((dept) => {
                      const checked = selectedDeptIds.includes(dept.id);
                      return (
                        <label
                          key={dept.id}
                          className="flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs hover:bg-muted/40"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedDeptIds([...selectedDeptIds, dept.id]);
                              else setSelectedDeptIds(selectedDeptIds.filter((id) => id !== dept.id));
                            }}
                            className="accent-[#008C83]"
                          />
                          <span className="truncate font-medium">{dept.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {bundle.employees.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="text-xs font-medium text-foreground">
                      Assigned Employees ({selectedProfileIds.length} selected)
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedProfileIds(
                          selectedProfileIds.length === bundle.employees.length
                            ? []
                            : bundle.employees.map((e) => e.id)
                        )
                      }
                      className="text-[11px] font-medium text-[#008C83] hover:underline"
                    >
                      {selectedProfileIds.length === bundle.employees.length ? "Clear all" : "Select all active staff"}
                    </button>
                  </div>
                  <div className="grid max-h-44 gap-1.5 overflow-y-auto rounded-lg border p-2 sm:grid-cols-2">
                    {bundle.employees.map((emp) => {
                      const checked = selectedProfileIds.includes(emp.id);
                      return (
                        <label
                          key={emp.id}
                          className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-muted/40"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedProfileIds([...selectedProfileIds, emp.id]);
                              else setSelectedProfileIds(selectedProfileIds.filter((id) => id !== emp.id));
                            }}
                            className="accent-[#008C83]"
                          />
                          <span className="truncate">
                            {emp.full_name}
                            {emp.department_name ? ` (${emp.department_name})` : ""}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Validation Errors & Warnings */}
            {(liveValidation.errors.length > 0 || liveValidation.warnings.length > 0) && (
              <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/80 p-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                {liveValidation.errors.map((err) => (
                  <p key={err} className="flex items-start gap-1.5 font-medium text-red-700 dark:text-red-300">
                    <ShieldAlert size={14} className="mt-0.5 shrink-0" />
                    <span>{err}</span>
                  </p>
                ))}
                {liveValidation.warnings.map((warn) => (
                  <p key={warn} className="flex items-start gap-1.5">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-600" />
                    <span>{warn}</span>
                  </p>
                ))}
                {(capturedAccuracy !== null && capturedAccuracy > Math.max(gpsAccuracy, 75)) ||
                liveValidation.likelySwappedLatLng ? (
                  <label className="mt-2 flex cursor-pointer items-start gap-2 border-t border-amber-200 pt-2">
                    <input
                      type="checkbox"
                      checked={allowLowAccuracySave}
                      onChange={(e) => setAllowLowAccuracySave(e.target.checked)}
                      className="mt-0.5 accent-[#008C83]"
                    />
                    <span>
                      I have manually verified these exact decimal coordinates on the map and authorize saving despite
                      indoor GPS signal uncertainty.
                    </span>
                  </label>
                ) : null}
              </div>
            )}

            {/* Official Coordinate Update Confirmation */}
            {editingOffice && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#008C83]/30 bg-[#008C83]/5 p-3.5 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={confirmOfficialUpdate}
                  onChange={(e) => setConfirmOfficialUpdate(e.target.checked)}
                  className="mt-0.5 accent-[#008C83]"
                />
                <span>
                  <strong>Confirm Official Geofence Update:</strong> Update official coordinates/settings for{" "}
                  <strong>{editingOffice.name}</strong>, record this change in the audit trail, and synchronize the new
                  configuration to authorized employees (historical attendance records retain their original policy
                  snapshot).
                </span>
              </label>
            )}

            <div className="flex justify-end gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  saving ||
                  !liveValidation.valid ||
                  (Boolean(editingOffice) && !confirmOfficialUpdate)
                }
                className="bg-[#008C83] text-white hover:bg-[#00756E]"
              >
                {saving ? (
                  <>
                    <Loader2 size={14} className="mr-1.5 animate-spin" />
                    Saving Configuration...
                  </>
                ) : (
                  <>
                    <ShieldCheck size={14} className="mr-1.5" />
                    Save Configuration
                  </>
                )}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
    </section>
  );
}

export function SmartOfficeCreator({ grant }: { grant: WorkspaceGrant }) {
  const [state, action, pending] = useActionState(mutateWorkspace, initialState);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [entryRadius, setEntryRadius] = useState(150);
  const [exitRadius, setExitRadius] = useState(200);

  function captureGps() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoStatus("Browser geolocation is unavailable. Enter coordinates manually below.");
      return;
    }
    setGeoStatus("Capturing GPS coordinates...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        const acc = Math.round(pos.coords.accuracy);
        setAccuracy(acc);
        setGeoStatus(
          acc <= 50
            ? `Coordinates captured (±${acc}m accuracy — high precision).`
            : `Coordinates captured (±${acc}m accuracy — consider moving outdoors or verifying manually).`
        );
      },
      (err) => {
        setGeoStatus(`GPS unavailable (${err.message}). Enter coordinates manually below.`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  const radiusInvalid = exitRadius <= entryRadius;

  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2 sm:items-end">
      <input type="hidden" name="org" value={grant.organization_id} />
      <input type="hidden" name="workspace" value={grant.workspace} />
      <input type="hidden" name="department" value={grant.department_id ?? ""} />
      <input type="hidden" name="intent" value="office" />

      <Field label="Office / location name" name="name" required placeholder="e.g. IT Park AUST Havelian" />
      <Field label="Street address" name="address" placeholder="Floor, building, city" />

      <div className="col-span-full flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Compass size={15} className="text-[#008C83]" aria-hidden="true" />
          <span>{geoStatus || "Capture current device GPS or enter coordinates manually."}</span>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={captureGps}>
          <LocateFixed size={14} className="mr-1.5" aria-hidden="true" />
          Use Current GPS Location
        </Button>
      </div>

      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
        <span>Latitude</span>
        <Input
          name="lat"
          type="number"
          step="0.000001"
          value={lat}
          onChange={(e) => setLat(e.target.value)}
          placeholder="34.044250"
          className="h-10 bg-background"
        />
      </label>

      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
        <span>Longitude</span>
        <Input
          name="lng"
          type="number"
          step="0.000001"
          value={lng}
          onChange={(e) => setLng(e.target.value)}
          placeholder="73.128120"
          className="h-10 bg-background"
        />
      </label>

      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
        <span>Entry radius (metres) *</span>
        <Input
          name="entryRadius"
          type="number"
          min={25}
          max={1000}
          value={entryRadius}
          onChange={(e) => setEntryRadius(Number(e.target.value) || 150)}
          required
          className="h-10 bg-background"
        />
      </label>

      <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
        <span>Exit radius (metres) *</span>
        <Input
          name="exitRadius"
          type="number"
          min={50}
          max={1500}
          value={exitRadius}
          onChange={(e) => setExitRadius(Number(e.target.value) || 200)}
          required
          className="h-10 bg-background"
        />
      </label>

      {accuracy !== null && (
        <p className="col-span-full text-xs text-muted-foreground">
          Last GPS accuracy: ±{accuracy}m · Geofence band: {entryRadius}m entry / {exitRadius}m exit
        </p>
      )}
      {radiusInvalid && (
        <p className="col-span-full flex items-center gap-1.5 text-xs text-red-600">
          <ShieldAlert size={13} /> Exit radius must be greater than entry radius to prevent GPS bounce.
        </p>
      )}

      <div className="col-span-full">
        <Button type="submit" disabled={pending || radiusInvalid} className="bg-[#008C83] text-white hover:bg-[#00756E]">
          {pending ? "Saving..." : "Save Configuration"}
        </Button>
      </div>
      {state.error && <p role="alert" className="col-span-full text-sm text-destructive">{state.error}</p>}
      {state.success && <p role="status" className="col-span-full text-sm text-emerald-700 dark:text-emerald-300">{state.success}</p>}
    </form>
  );
}

export function MyWorkLocationsPanel({
  grant,
  requests,
}: {
  grant: WorkspaceGrant;
  requests: WorkLocationRequestRow[];
}) {
  const [state, action, pending] = useActionState(mutateWorkspace, initialState);
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [accuracy, setAccuracy] = useState("");
  const [geoMsg, setGeoMsg] = useState<string | null>(null);

  function captureHomeGps() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoMsg("Geolocation is unavailable in this browser.");
      return;
    }
    setGeoMsg("Capturing coordinates...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setAccuracy(String(Math.round(pos.coords.accuracy)));
        setGeoMsg(`Location captured (±${Math.round(pos.coords.accuracy)}m). Only HR/Admin can view private home coordinates.`);
      },
      (err) => setGeoMsg(`GPS unavailable (${err.message}). You may still submit with address & reason.`),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Home size={18} className="text-[#008C83]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-foreground">My Work Locations &amp; WFH Requests</h2>
            <p className="text-xs text-muted-foreground">
              Request approval for Work From Home, client visits, or temporary remote locations. Private coordinates are restricted to HR.
            </p>
          </div>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={captureHomeGps}>
          <LocateFixed size={14} className="mr-1.5" aria-hidden="true" />
          Capture Current GPS
        </Button>
      </div>

      {geoMsg && <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">{geoMsg}</p>}

      <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:items-end">
        <input type="hidden" name="org" value={grant.organization_id} />
        <input type="hidden" name="workspace" value={grant.workspace} />
        <input type="hidden" name="department" value={grant.department_id ?? ""} />
        <input type="hidden" name="intent" value="work-location-request" />
        <input type="hidden" name="lat" value={lat} />
        <input type="hidden" name="lng" value={lng} />
        <input type="hidden" name="accuracy" value={accuracy} />

        <Choice
          label="Location type"
          name="locationType"
          options={[
            { value: "home", label: "Work From Home (WFH)" },
            { value: "secondary", label: "Secondary Work Location" },
            { value: "temporary_remote", label: "Temporary Remote" },
            { value: "client_site", label: "Client Site Visit" },
            { value: "field_work", label: "Approved Field Work" },
          ]}
        />
        <Field label="Descriptive name" name="name" required placeholder="e.g. Home Office - Abbottabad" />
        <Field label="Address / Area (private to HR)" name="address" placeholder="Street / Sector / City" />
        <Field label="Start date" name="from" type="date" required />
        <Field label="End date (optional)" name="to" type="date" />
        <Field label="Reason" name="reason" required minLength={5} placeholder="Reason for remote / WFH request" />

        <div className="col-span-full">
          <Button type="submit" disabled={pending} size="sm" className="bg-[#008C83] text-white hover:bg-[#00756E]">
            {pending ? "Submitting..." : "Submit Location Request"}
          </Button>
        </div>
        {state.error && <p role="alert" className="col-span-full text-sm text-destructive">{state.error}</p>}
        {state.success && <p role="status" className="col-span-full text-sm text-emerald-700 dark:text-emerald-300">{state.success}</p>}
      </form>

      {requests.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="px-3 py-2 font-semibold uppercase text-muted-foreground">Location</th>
                <th className="px-3 py-2 font-semibold uppercase text-muted-foreground">Type</th>
                <th className="px-3 py-2 font-semibold uppercase text-muted-foreground">Dates</th>
                <th className="px-3 py-2 font-semibold uppercase text-muted-foreground">Status</th>
                <th className="px-3 py-2 font-semibold uppercase text-muted-foreground">Review note</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-medium text-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin size={12} className="text-[#008C83]" />
                      {r.name}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{labelStatus(r.location_type)}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.starts_on}{r.ends_on ? ` → ${r.ends_on}` : " (Ongoing)"}</td>
                  <td className="px-3 py-2"><StatusBadge status={r.status} /></td>
                  <td className="px-3 py-2 text-muted-foreground">{r.review_note || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function OrganizationSetupChecklist({
  departmentsCount,
  officesCount,
  teamsCount,
  schedulesCount,
  assignedEmployeesCount,
}: {
  departmentsCount: number;
  officesCount: number;
  teamsCount: number;
  schedulesCount: number;
  assignedEmployeesCount: number;
}) {
  const items = [
    { label: "Departments configured", done: departmentsCount > 0, detail: `${departmentsCount} active` },
    { label: "Office locations & geofences", done: officesCount > 0, detail: `${officesCount} configured` },
    { label: "Teams & leads", done: teamsCount > 0, detail: `${teamsCount} active` },
    { label: "Work schedules", done: schedulesCount > 0, detail: `${schedulesCount} configured` },
    { label: "Employees assigned to departments", done: assignedEmployeesCount > 0, detail: `${assignedEmployeesCount} assigned` },
  ];
  const completed = items.filter((i) => i.done).length;

  return (
    <section className="mb-5 rounded-xl border bg-card p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-foreground">Organization Setup Status</h2>
          <p className="text-xs text-muted-foreground">Live configuration checklist from your organization database.</p>
        </div>
        <span className="rounded-full bg-[#008C83]/10 px-3 py-1 text-xs font-semibold text-[#008C83]">
          {completed} / {items.length} Complete
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {items.map((item) => (
          <div key={item.label} className="flex items-start gap-2 rounded-lg border bg-muted/20 p-3 text-xs">
            <CheckCircle2
              size={15}
              className={item.done ? "mt-0.5 shrink-0 text-emerald-600" : "mt-0.5 shrink-0 text-muted-foreground/40"}
            />
            <div>
              <p className="font-medium text-foreground">{item.label}</p>
              <p className="text-muted-foreground">{item.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
