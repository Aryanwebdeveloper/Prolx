"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../../supabase/client";
import {
  computeJitteredHeartbeatDelay,
  DEFAULT_ENTRY_RADIUS_M,
  DEFAULT_EXIT_RADIUS_M,
  DEFAULT_MAX_GPS_ACCURACY_M,
  ENTRY_CONFIRMATION_SECONDS,
  EXIT_CONFIRMATION_SECONDS,
  EXTENDED_UNVERIFIED_MS,
  FOLLOWUP_CONFIRMATION_SAMPLE_MS,
  GPS_OBSERVATION_FRESHNESS_MS,
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_STALE_WARNING_MS,
  INITIAL_GPS_TIMEOUT_MS,
  OFFICE_CONFIG_BROADCAST_CHANNEL,
} from "@/lib/prolx-os/attendance-config";
import type {
  AttendancePolicy30,
  AuthorizedWorkLocation,
  GpsObservation,
  LocationVerificationState,
} from "@/lib/prolx-os/attendance-types";
import {
  createInitialGeofenceContext,
  evaluateGeofence,
  stepGeofenceMachine,
  type GeofenceMachineContext,
} from "@/lib/prolx-os/geofence";
import {
  classifyAdaptiveLocation,
  refineObservationBuffer,
  type AdaptiveClassification,
  type RawGpsObservation,
  type VerificationMethod,
} from "@/lib/prolx-os/location-refinement";
import {
  enqueueOfflineAttendance,
  flushOfflineAttendanceQueue,
} from "@/lib/prolx-os/offline-attendance";

export type LocationPermissionStatus = "unknown" | "granted" | "prompt" | "denied" | "unsupported";

export type SyncStatusLabel =
  | "Live Monitoring"
  | "Synced"
  | "Pending Synchronization"
  | "Offline"
  | "Location Unverified";

export type AttendanceLocationSnapshot = {
  permission: LocationPermissionStatus;
  confirmedState: LocationVerificationState;
  candidateState: LocationVerificationState;
  locationName: string | null;
  nearestOfficeName: string | null;
  assignedOfficeId: string | null;
  assignedOfficeName: string | null;
  assignedOfficeDistanceMeters: number | null;
  lastConfirmedLocation: string | null;
  confidence: "high" | "medium" | "uncertain" | "unavailable";
  distanceMeters: number | null;
  accuracyMeters: number | null;
  effectiveEntryRadiusMeters: number;
  effectiveExitRadiusMeters: number;
  effectiveMaxAccuracyMeters: number;
  lastVerifiedAtMs: number | null;
  lastServerSyncAtMs: number | null;
  nextHeartbeatAtMs: number | null;
  syncStatus: SyncStatusLabel;
  latestCoords: { lat: number; lng: number; accuracy: number } | null;
  filteredCoords: { lat: number; lng: number } | null;
  adaptive: AdaptiveClassification | null;
  verificationMethod: VerificationMethod;
  officeConfigVersion: number;
  mobileVerifiedUntilMs: number | null;
  isStale: boolean;
  isRetryingLocation: boolean;
  isOnline: boolean;
  isPageVisible: boolean;
  isLeaderTab: boolean;
  deviceSessionId: string;
  errorMessage: string | null;
  requestLocationNow: () => void;
  applyMobileVerification: (details: {
    lat: number;
    lng: number;
    accuracyM: number;
    distanceM: number;
    officeName: string;
    freshnessMinutes?: number;
  }) => void;
};

const AttendanceLocationContext = createContext<AttendanceLocationSnapshot | null>(null);

export function useAttendanceLocation() {
  return useContext(AttendanceLocationContext);
}

function getOrCreateDeviceSessionId(): string {
  if (typeof window === "undefined") return "server";
  const key = "prolx_device_session_id";
  let id = window.sessionStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    window.sessionStorage.setItem(key, id);
  }
  return id;
}

function isProtectedDashboardRoute(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.startsWith("/dashboard");
}

const DEFAULT_POLICY = {
  auto_location_verification: true,
  auto_checkin_enabled: false,
  auto_exit_detection: true,
  auto_reentry_detection: true,
  entry_radius_m: DEFAULT_ENTRY_RADIUS_M,
  exit_radius_m: DEFAULT_EXIT_RADIUS_M,
  gps_accuracy_m: DEFAULT_MAX_GPS_ACCURACY_M,
  entry_confirmation_seconds: ENTRY_CONFIRMATION_SECONDS,
  exit_confirmation_seconds: EXIT_CONFIRMATION_SECONDS,
  heartbeat_interval_seconds: HEARTBEAT_INTERVAL_MS / 1000,
  gps_freshness_seconds: GPS_OBSERVATION_FRESHNESS_MS / 1000,
  stale_evidence_seconds: HEARTBEAT_STALE_WARNING_MS / 1000,
  unverified_warning_seconds: EXTENDED_UNVERIFIED_MS / 1000,
  effective_transition_policy: "first_reliable_outside" as const,
  reset_generation: 2,
};

export function AttendanceLocationProvider({
  orgId,
  locations,
  assignedOfficeId = null,
  assignedOfficeName: propAssignedOfficeName = null,
  policy,
  hasActiveSession,
  isCheckedOut,
  approvedWorkMode,
  initialLocationState,
  initialLastSyncIso,
  children,
}: {
  orgId: string;
  locations: AuthorizedWorkLocation[];
  assignedOfficeId?: string | null;
  assignedOfficeName?: string | null;
  policy?: Partial<AttendancePolicy30> | null;
  hasActiveSession: boolean;
  isCheckedOut: boolean;
  approvedWorkMode?: "office" | "wfh" | "field" | "remote";
  initialLocationState?: LocationVerificationState;
  initialLastSyncIso?: string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const effectivePolicy = useMemo(() => {
    const merged = { ...DEFAULT_POLICY, ...(policy ?? {}) };
    // Normalize legacy 120s/180s defaults when no custom override was explicitly configured beyond v1
    return merged;
  }, [policy]);

  const [deviceSessionId] = useState(() => getOrCreateDeviceSessionId());
  const [permission, setPermission] = useState<LocationPermissionStatus>("unknown");
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const [isPageVisible, setIsPageVisible] = useState(() =>
    typeof document !== "undefined" ? document.visibilityState === "visible" : true
  );
  const [isLeaderTab, setIsLeaderTab] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [latestCoords, setLatestCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [filteredCoords, setFilteredCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [adaptive, setAdaptive] = useState<AdaptiveClassification | null>(null);
  const [officeConfigVersion, setOfficeConfigVersion] = useState<number>(1);
  const [mobileVerifiedUntilMs, setMobileVerifiedUntilMs] = useState<number | null>(null);
  const obsBufferRef = useRef<RawGpsObservation[]>([]);
  const [assignedOfficeDistanceMeters, setAssignedOfficeDistanceMeters] = useState<number | null>(null);
  const [effectiveRadii, setEffectiveRadii] = useState(() => ({
    entry: effectivePolicy.entry_radius_m,
    exit: effectivePolicy.exit_radius_m,
    accuracy: effectivePolicy.gps_accuracy_m,
  }));
  const [isStale, setIsStale] = useState(false);
  const [isRetryingLocation, setIsRetryingLocation] = useState(false);
  const [lastServerSyncAtMs, setLastServerSyncAtMs] = useState<number | null>(() =>
    initialLastSyncIso ? new Date(initialLastSyncIso).getTime() : null
  );
  const [nextHeartbeatAtMs, setNextHeartbeatAtMs] = useState<number | null>(null);
  const [syncPending, setSyncPending] = useState(false);

  const [machine, setMachine] = useState<GeofenceMachineContext>(() =>
    createInitialGeofenceContext(initialLocationState ?? "Waiting for Location")
  );

  const machineRef = useRef(machine);
  machineRef.current = machine;
  const latestCoordsRef = useRef<{ lat: number; lng: number; accuracy: number } | null>(null);
  latestCoordsRef.current = latestCoords;
  const latestObsRef = useRef<GpsObservation | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const followupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timeoutStreakRef = useRef<number>(0);
  const inFlightTransitionRef = useRef<boolean>(false);
  const autoCheckinAttemptedRef = useRef<boolean>(false);
  const backoffRef = useRef<number>(0);
  const sessionActiveRef = useRef<boolean>(hasActiveSession);
  sessionActiveRef.current = hasActiveSession;

  const resolvedAssignedOffice = useMemo(() => {
    if (assignedOfficeId) {
      const match = locations.find((l) => l.id === assignedOfficeId);
      if (match) return match;
    }
    const flagged = locations.find((l) => l.is_assigned && l.location_type === "office");
    if (flagged) return flagged;
    const activeOffices = locations.filter((l) => l.active && l.location_type === "office");
    if (propAssignedOfficeName) {
      const byName = activeOffices.find((l) => l.name === propAssignedOfficeName);
      if (byName) return byName;
    }
    return activeOffices.length === 1 ? activeOffices[0] : null;
  }, [assignedOfficeId, propAssignedOfficeName, locations]);

  // Synchronize machine state when authoritative server session completes or refreshes
  useEffect(() => {
    if (isCheckedOut && !hasActiveSession) {
      setNextHeartbeatAtMs(null);
      setMachine((prev) => ({
        ...prev,
        confirmedState: initialLocationState ?? prev.confirmedState,
        candidateState: initialLocationState ?? prev.candidateState,
      }));
    } else if (initialLocationState && initialLocationState !== "Waiting for Location") {
      setMachine((prev) =>
        prev.lastFreshObservationAtMs === null
          ? { ...prev, confirmedState: initialLocationState, candidateState: initialLocationState }
          : prev
      );
    }
  }, [hasActiveSession, isCheckedOut, initialLocationState]);

  const dispatchServerEvent = useCallback(
    async (
      eventType:
        | "auto_check_in"
        | "office_exit"
        | "office_reentry"
        | "location_unverified"
        | "location_recovered",
      obs: GpsObservation | null,
      metadata: Record<string, unknown> = {}
    ) => {
      if (!isProtectedDashboardRoute()) return;
      if (inFlightTransitionRef.current) return;
      inFlightTransitionRef.current = true;
      setSyncPending(true);
      const eventId = crypto.randomUUID();
      const payload = {
        orgId,
        eventId,
        eventType,
        lat: obs?.latitude ?? null,
        lng: obs?.longitude ?? null,
        accuracy: obs?.accuracyMeters ?? null,
        deviceSessionId,
        occurredAt: obs ? new Date(obs.timestampMs).toISOString() : new Date().toISOString(),
        source: "auto_geofence",
        metadata,
      };

      try {
        if (!navigator.onLine) {
          await enqueueOfflineAttendance({
            id: eventId,
            orgId,
            eventType,
            breakType: null,
            deviceTimestamp: payload.occurredAt,
            latitude: payload.lat,
            longitude: payload.lng,
            accuracyMeters: payload.accuracy,
            deviceSessionId,
            resetGeneration: effectivePolicy.reset_generation,
            metadata,
          });
          return;
        }
        const res = await fetch("/api/attendance/event", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          backoffRef.current = 0;
          setLastServerSyncAtMs(Date.now());
          router.refresh();
        }
      } catch {
        await enqueueOfflineAttendance({
          id: eventId,
          orgId,
          eventType,
          breakType: null,
          deviceTimestamp: payload.occurredAt,
          latitude: payload.lat,
          longitude: payload.lng,
          accuracyMeters: payload.accuracy,
          deviceSessionId,
          resetGeneration: effectivePolicy.reset_generation,
          metadata,
        }).catch(() => {});
      } finally {
        inFlightTransitionRef.current = false;
        setSyncPending(false);
      }
    },
    [orgId, deviceSessionId, effectivePolicy.reset_generation, router]
  );

  const processObservation = useCallback(
    (obs: GpsObservation) => {
      if (!isProtectedDashboardRoute()) return;
      latestObsRef.current = obs;
      timeoutStreakRef.current = 0;
      setPermission("granted");
      setErrorMessage(null);
      setIsStale(false);
      setIsRetryingLocation(false);
      setLatestCoords({
        lat: obs.latitude,
        lng: obs.longitude,
        accuracy: Math.round(obs.accuracyMeters),
      });

      const { nextBuffer, refined } = refineObservationBuffer(obsBufferRef.current, {
        lat: obs.latitude,
        lng: obs.longitude,
        accuracy: obs.accuracyMeters,
        timestampMs: obs.timestampMs,
      });
      obsBufferRef.current = nextBuffer;
      setFilteredCoords({ lat: refined.filteredLat, lng: refined.filteredLng });

      const evaluation = evaluateGeofence(obs, locations, effectivePolicy, {
        assignedOfficeId: resolvedAssignedOffice?.id ?? assignedOfficeId,
      });
      const adaptiveResult = classifyAdaptiveLocation({
        distanceMeters: evaluation.distanceMeters ?? 0,
        reportedAccuracyM: refined.reportedAccuracyM,
        sampleCount: refined.sampleCount,
        isConsistent: refined.isConsistent,
        previouslyConfirmedInside: machineRef.current.confirmedState === "Inside Office",
        mobileVerifiedActive: Boolean(mobileVerifiedUntilMs && Date.now() < mobileVerifiedUntilMs),
        policy: {
          entryRadiusM: evaluation.effectiveEntryRadius,
          exitRadiusM: evaluation.effectiveExitRadius,
          standardMaxAccuracyM:
            evaluation.location?.gps_accuracy_m ??
            resolvedAssignedOffice?.gps_accuracy_m ??
            effectivePolicy.gps_accuracy_m,
        },
      });
      setAdaptive(adaptiveResult);
      setAssignedOfficeDistanceMeters(
        evaluation.assignedOfficeDistanceMeters ?? evaluation.distanceMeters
      );
      setEffectiveRadii({
        entry: evaluation.effectiveEntryRadius,
        exit: evaluation.effectiveExitRadius,
        accuracy:
          evaluation.location?.gps_accuracy_m ??
          resolvedAssignedOffice?.gps_accuracy_m ??
          effectivePolicy.gps_accuracy_m,
      });

      // Capture previous confirmedState BEFORE updating machineRef so re-entry/recovery transitions fire reliably!
      const prevConfirmedState = machineRef.current.confirmedState;
      const { next, action } = stepGeofenceMachine(
        machineRef.current,
        obs,
        evaluation,
        effectivePolicy,
        {
          minObservations: 2,
          hasActiveSession: sessionActiveRef.current,
          approvedWorkMode,
        }
      );

      setMachine(next);
      machineRef.current = next;

      // Stationary device confirmation helper:
      // watchPosition does not fire a 2nd event when an employee sits still at their desk.
      // Schedule a single local GPS sample when Entry Pending or Exit Pending needs confirmation.
      if (followupTimerRef.current) {
        clearTimeout(followupTimerRef.current);
        followupTimerRef.current = null;
      }
      if (
        typeof navigator !== "undefined" &&
        "geolocation" in navigator &&
        (next.candidateState === "Entry Pending" || next.candidateState === "Exit Pending")
      ) {
        const startedAt = next.candidateStartedAtMs ?? obs.timestampMs;
        const elapsedMs = Math.max(0, Date.now() - startedAt);
        const targetWindowMs =
          next.candidateState === "Entry Pending"
            ? prevConfirmedState === "Outside Office"
              ? effectivePolicy.entry_confirmation_seconds * 1000
              : FOLLOWUP_CONFIRMATION_SAMPLE_MS
            : sessionActiveRef.current
              ? effectivePolicy.exit_confirmation_seconds * 1000
              : Math.min(8_000, effectivePolicy.exit_confirmation_seconds * 1000);
        const waitMs = Math.max(2_500, targetWindowMs - elapsedMs + 400);

        followupTimerRef.current = setTimeout(() => {
          followupTimerRef.current = null;
          if (!isProtectedDashboardRoute()) return;
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const rawTs = pos.timestamp || Date.now();
              const prevTs = machineRef.current.lastFreshObservationAtMs ?? 0;
              processObservation({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                accuracyMeters: pos.coords.accuracy,
                timestampMs: rawTs > prevTs ? rawTs : Date.now(),
              });
            },
            () => {},
            { enableHighAccuracy: true, timeout: INITIAL_GPS_TIMEOUT_MS, maximumAge: 0 }
          );
        }, waitMs);
      }

      if (!isLeaderTab) return;

      if (action.type === "confirmed_exit" && sessionActiveRef.current && effectivePolicy.auto_exit_detection) {
        void dispatchServerEvent("office_exit", obs, {
          effective_at: new Date(action.effectiveAtMs).toISOString(),
          confirmed_at: new Date(action.confirmedAtMs).toISOString(),
          last_reliable_inside_at: action.lastReliableInsideAtMs
            ? new Date(action.lastReliableInsideAtMs).toISOString()
            : null,
          first_reliable_outside_at: action.firstReliableOutsideAtMs
            ? new Date(action.firstReliableOutsideAtMs).toISOString()
            : null,
        });
      } else if (action.type === "confirmed_entry") {
        if (
          sessionActiveRef.current &&
          effectivePolicy.auto_reentry_detection &&
          (prevConfirmedState === "Outside Office" ||
            prevConfirmedState === "Outside Office — Verification Pending")
        ) {
          void dispatchServerEvent("office_reentry", obs, {
            effective_at: new Date(action.effectiveAtMs).toISOString(),
            confirmed_at: new Date(action.confirmedAtMs).toISOString(),
          });
        } else if (
          sessionActiveRef.current &&
          (prevConfirmedState === "Location Unverified" ||
            prevConfirmedState === "Waiting for Location" ||
            prevConfirmedState === "Verifying Location" ||
            prevConfirmedState === "GPS Unavailable")
        ) {
          void dispatchServerEvent("location_recovered", obs);
        } else if (
          !sessionActiveRef.current &&
          !isCheckedOut &&
          effectivePolicy.auto_checkin_enabled &&
          !autoCheckinAttemptedRef.current &&
          evaluation.classification === "strong_inside"
        ) {
          autoCheckinAttemptedRef.current = true;
          void dispatchServerEvent("auto_check_in", obs);
        }
      }
    },
    [
      locations,
      effectivePolicy,
      resolvedAssignedOffice,
      assignedOfficeId,
      isCheckedOut,
      approvedWorkMode,
      isLeaderTab,
      dispatchServerEvent,
    ]
  );

  // Re-evaluate immediately whenever Admin/HR updates office coordinates or geofence radii
  useEffect(() => {
    if (!latestObsRef.current || !isProtectedDashboardRoute()) return;
    const prev = latestObsRef.current;
    const evaluation = evaluateGeofence(prev, locations, effectivePolicy, {
      assignedOfficeId: resolvedAssignedOffice?.id ?? assignedOfficeId,
    });
    setAssignedOfficeDistanceMeters(
      evaluation.assignedOfficeDistanceMeters ?? evaluation.distanceMeters
    );
    setEffectiveRadii({
      entry: evaluation.effectiveEntryRadius,
      exit: evaluation.effectiveExitRadius,
      accuracy:
        evaluation.location?.gps_accuracy_m ??
        resolvedAssignedOffice?.gps_accuracy_m ??
        effectivePolicy.gps_accuracy_m,
    });
    // Re-evaluate state with updated office coordinates
    setOfficeConfigVersion((v) => v + 1);
    if (evaluation.classification === "strong_inside" && machineRef.current.confirmedState !== "Inside Office") {
      processObservation({ ...prev, timestampMs: Date.now() });
    } else if (evaluation.classification === "strong_outside" && machineRef.current.confirmedState === "Inside Office") {
      processObservation({ ...prev, timestampMs: Date.now() });
    } else {
      setMachine((curr) => ({
        ...curr,
        lastDistanceMeters: evaluation.distanceMeters,
        nearestOfficeId: evaluation.location?.id ?? curr.nearestOfficeId,
        nearestOfficeName: evaluation.location?.name ?? curr.nearestOfficeName,
      }));
    }
  }, [locations, effectivePolicy, resolvedAssignedOffice, assignedOfficeId, processObservation]);

  const handleObservation = useCallback(
    (pos: GeolocationPosition) => {
      const rawTs = pos.timestamp || Date.now();
      const prevTs = machineRef.current.lastFreshObservationAtMs ?? 0;
      processObservation({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyMeters: pos.coords.accuracy,
        timestampMs: rawTs > prevTs ? rawTs : Date.now(),
      });
    },
    [processObservation]
  );

  const handleGeoError = useCallback(
    (err: GeolocationPositionError) => {
      setIsRetryingLocation(false);
      if (err.code === err.PERMISSION_DENIED) {
        setPermission("denied");
        setErrorMessage("Location permission was denied. Enable location access in browser settings and click Retry Location.");
        setMachine((prev) => ({
          ...prev,
          confirmedState: "Permission Required",
          candidateState: "Permission Required",
        }));
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        setErrorMessage("GPS position is currently unavailable on this device.");
        setMachine((prev) => ({
          ...prev,
          confirmedState: prev.confirmedState === "Inside Office" ? "Location Unverified" : "GPS Unavailable",
          candidateState: "GPS Unavailable",
        }));
      } else {
        timeoutStreakRef.current += 1;
        setErrorMessage("High-accuracy GPS timed out indoors. Retrying fresh observation...");
        if (timeoutStreakRef.current >= 2 && typeof navigator !== "undefined" && navigator.geolocation) {
          // Graceful indoor fallback sample (still subject to gps_accuracy_m so coarse fixes show Location Unverified, never Outside Office)
          navigator.geolocation.getCurrentPosition(handleObservation, () => {}, {
            enableHighAccuracy: false,
            timeout: 8000,
            maximumAge: 5000,
          });
        }
      }
    },
    [handleObservation]
  );

  const stopWatcher = useCallback(() => {
    if (followupTimerRef.current) {
      clearTimeout(followupTimerRef.current);
      followupTimerRef.current = null;
    }
    if (watchIdRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const startWatcher = useCallback(
    (forceFreshRetry = false) => {
      if (!isProtectedDashboardRoute()) return;
      if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
        setPermission("unsupported");
        return;
      }

      if (forceFreshRetry) {
        setIsRetryingLocation(true);
        setErrorMessage(null);
        stopWatcher();
        setMachine((prev) =>
          prev.confirmedState !== "Inside Office"
            ? {
                ...prev,
                confirmedState: "Verifying Location",
                candidateState: "Verifying Location",
                candidateStartedAtMs: null,
                candidateObservationCount: 0,
              }
            : prev
        );
      } else if (watchIdRef.current !== null) {
        return;
      } else {
        setMachine((prev) =>
          prev.confirmedState === "Waiting for Location" || prev.confirmedState === "Permission Required"
            ? { ...prev, confirmedState: "Verifying Location", candidateState: "Verifying Location" }
            : prev
        );
      }

      // Fast fresh high-accuracy acquisition (5-15s target)
      navigator.geolocation.getCurrentPosition(handleObservation, handleGeoError, {
        enableHighAccuracy: true,
        timeout: INITIAL_GPS_TIMEOUT_MS,
        maximumAge: 0,
      });

      // Shared continuous high-accuracy watcher (never uses 30s-stale coarse IP/cell cache)
      watchIdRef.current = navigator.geolocation.watchPosition(handleObservation, handleGeoError, {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 3000,
      });
    },
    [handleObservation, handleGeoError, stopWatcher]
  );

  const requestLocationNow = useCallback(() => {
    if (!isProtectedDashboardRoute()) return;
    if (isCheckedOut && !hasActiveSession) {
      // Explicit user-initiated post-checkout diagnostic: single one-shot sample only (never restart continuous monitoring)
      if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
        setPermission("unsupported");
        return;
      }
      setIsRetryingLocation(true);
      setErrorMessage(null);
      navigator.geolocation.getCurrentPosition(handleObservation, handleGeoError, {
        enableHighAccuracy: true,
        timeout: INITIAL_GPS_TIMEOUT_MS,
        maximumAge: 0,
      });
      return;
    }
    startWatcher(true);
  }, [isCheckedOut, hasActiveSession, handleObservation, handleGeoError, startWatcher]);

  const applyMobileVerification = useCallback(
    (details: {
      lat: number;
      lng: number;
      accuracyM: number;
      distanceM: number;
      officeName: string;
      freshnessMinutes?: number;
    }) => {
      const freshnessMs = (details.freshnessMinutes ?? 30) * 60_000;
      const until = Date.now() + freshnessMs;
      setMobileVerifiedUntilMs(until);
      setLatestCoords({ lat: details.lat, lng: details.lng, accuracy: Math.round(details.accuracyM) });
      setFilteredCoords({ lat: details.lat, lng: details.lng });
      setAssignedOfficeDistanceMeters(Math.round(details.distanceM));
      setIsStale(false);
      setErrorMessage(null);
      setAdaptive(
        classifyAdaptiveLocation({
          distanceMeters: details.distanceM,
          reportedAccuracyM: details.accuracyM,
          sampleCount: 2,
          isConsistent: true,
          mobileVerifiedActive: true,
          policy: {
            entryRadiusM: effectiveRadii.entry,
            exitRadiusM: effectiveRadii.exit,
            standardMaxAccuracyM: effectiveRadii.accuracy,
          },
        })
      );
      setMachine((prev) => ({
        ...prev,
        confirmedState: "Inside Office",
        candidateState: "Inside Office",
        lastLocationName: details.officeName,
        nearestOfficeName: details.officeName,
        lastConfirmedLocation: details.officeName,
        lastDistanceMeters: Math.round(details.distanceM),
        lastAccuracyMeters: Math.round(details.accuracyM),
        lastFreshObservationAtMs: Date.now(),
        confidence: "high",
      }));
      setLastServerSyncAtMs(Date.now());
      router.refresh();
    },
    [effectiveRadii, router]
  );

  // Multi-tab leader election + Office configuration invalidation listener via BroadcastChannel
  useEffect(() => {
    if (typeof window === "undefined" || !isProtectedDashboardRoute()) return;

    const cleanups: Array<() => void> = [];

    if ("BroadcastChannel" in window) {
      const bc = new BroadcastChannel(`prolx_att_${orgId}`);
      const tabId = crypto.randomUUID();
      let lastLeaderPing = Date.now();

      bc.onmessage = (ev) => {
        if (ev.data?.type === "leader_ping" && ev.data.tabId !== tabId) {
          lastLeaderPing = Date.now();
          if (ev.data.tabId < tabId) setIsLeaderTab(false);
        }
      };

      const interval = setInterval(() => {
        if (Date.now() - lastLeaderPing > 12000) setIsLeaderTab(true);
        if (isLeaderTab) bc.postMessage({ type: "leader_ping", tabId });
      }, 5000);
      bc.postMessage({ type: "leader_ping", tabId });

      const officeSyncBc = new BroadcastChannel(OFFICE_CONFIG_BROADCAST_CHANNEL);
      officeSyncBc.onmessage = (ev) => {
        if (!ev.data?.orgId || ev.data.orgId === orgId) {
          router.refresh();
        }
      };

      cleanups.push(() => {
        clearInterval(interval);
        bc.close();
        officeSyncBc.close();
      });
    }

    // Listen for live Supabase office / policy updates so employee devices refresh cached geofences
    try {
      const supabase = createClient();
      const channel = supabase
        .channel(`prolx-office-cfg-${orgId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "offices", filter: `organization_id=eq.${orgId}` },
          () => {
            router.refresh();
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "attendance_policies", filter: `organization_id=eq.${orgId}` },
          () => {
            router.refresh();
          }
        )
        .subscribe();

      cleanups.push(() => {
        void supabase.removeChannel(channel);
      });
    } catch {
      // Realtime optional fallback
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }, [orgId, isLeaderTab, router]);

  // Automatic permission check & watcher lifecycle (stops immediately on checkout!)
  useEffect(() => {
    if (!isProtectedDashboardRoute()) {
      stopWatcher();
      return;
    }
    if (!effectivePolicy.auto_location_verification || (isCheckedOut && !hasActiveSession)) {
      stopWatcher();
      return;
    }
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setPermission("unsupported");
      return;
    }

    let cancelled = false;
    let permStatus: PermissionStatus | null = null;

    const init = async () => {
      if ("permissions" in navigator && typeof navigator.permissions.query === "function") {
        try {
          permStatus = await navigator.permissions.query({ name: "geolocation" as PermissionName });
          if (cancelled) return;
          setPermission(permStatus.state as LocationPermissionStatus);
          if (permStatus.state === "granted") {
            startWatcher(false);
          } else {
            setMachine((prev) => ({
              ...prev,
              confirmedState: "Permission Required",
              candidateState: "Permission Required",
            }));
          }
          permStatus.onchange = () => {
            if (!permStatus) return;
            setPermission(permStatus.state as LocationPermissionStatus);
            if (permStatus.state === "granted") startWatcher(true);
            else stopWatcher();
          };
          return;
        } catch {
          // Fallback if Permissions API is unavailable
        }
      }
      startWatcher(false);
    };

    void init();
    return () => {
      cancelled = true;
      if (permStatus) permStatus.onchange = null;
      stopWatcher();
    };
  }, [effectivePolicy.auto_location_verification, hasActiveSession, isCheckedOut, startWatcher, stopWatcher]);

  // Visibility, pageshow, and online recovery
  useEffect(() => {
    if (!isProtectedDashboardRoute()) return;
    const onOnline = () => {
      setIsOnline(true);
      void flushOfflineAttendanceQueue(orgId, effectivePolicy.reset_generation);
      if (permission === "granted" && (!isCheckedOut || hasActiveSession)) {
        navigator.geolocation?.getCurrentPosition(handleObservation, handleGeoError, {
          enableHighAccuracy: true,
          timeout: INITIAL_GPS_TIMEOUT_MS,
          maximumAge: 0,
        });
      }
    };
    const onOffline = () => setIsOnline(false);
    const onVisibility = () => {
      const visible = document.visibilityState === "visible";
      setIsPageVisible(visible);
      if (visible && permission === "granted" && (!isCheckedOut || hasActiveSession)) {
        navigator.geolocation?.getCurrentPosition(handleObservation, handleGeoError, {
          enableHighAccuracy: true,
          timeout: INITIAL_GPS_TIMEOUT_MS,
          maximumAge: 3000,
        });
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onVisibility);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onVisibility);
    };
  }, [
    orgId,
    effectivePolicy.reset_generation,
    permission,
    hasActiveSession,
    isCheckedOut,
    handleObservation,
    handleGeoError,
  ]);

  // 5-Minute Jittered Server Heartbeat + Local GPS Freshness Check (only when checked in & leader tab)
  // NOTE: Uses latestCoordsRef so frequent local GPS updates NEVER reset the 5-minute heartbeat timer.
  useEffect(() => {
    if (!isProtectedDashboardRoute() || !hasActiveSession || isCheckedOut || !isLeaderTab) {
      setNextHeartbeatAtMs(null);
      return;
    }

    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const baseMs = Math.max(60_000, (effectivePolicy.heartbeat_interval_seconds ?? 300) * 1000);
    const gpsFreshnessMs = (effectivePolicy.gps_freshness_seconds ?? 180) * 1000;
    const extendedUnverifiedMs = (effectivePolicy.unverified_warning_seconds ?? 600) * 1000;

    // Local GPS freshness check every 60s (ZERO network requests!)
    const localFreshnessTimer = setInterval(() => {
      const lastObs = machineRef.current.lastFreshObservationAtMs;
      const ageMs = lastObs ? Date.now() - lastObs : Infinity;
      if (ageMs >= gpsFreshnessMs) {
        setIsStale(true);
        if (permission === "granted" && document.visibilityState === "visible") {
          navigator.geolocation?.getCurrentPosition(handleObservation, handleGeoError, {
            enableHighAccuracy: true,
            timeout: INITIAL_GPS_TIMEOUT_MS,
            maximumAge: 0,
          });
        }
      }
    }, 60_000);

    const scheduleNext = () => {
      if (cancelled || !sessionActiveRef.current) return;
      const delay = computeJitteredHeartbeatDelay(baseMs);
      setNextHeartbeatAtMs(Date.now() + delay);

      timeoutId = setTimeout(async () => {
        if (cancelled || !sessionActiveRef.current) return;
        const now = Date.now();
        const lastObs = machineRef.current.lastFreshObservationAtMs;
        const ageMs = lastObs ? now - lastObs : Infinity;

        if (
          ageMs >= extendedUnverifiedMs &&
          machineRef.current.confirmedState !== "Location Unverified" &&
          machineRef.current.confirmedState !== "Outside Office" &&
          machineRef.current.confirmedState !== "Outside Office — Verification Pending" &&
          approvedWorkMode !== "wfh" &&
          approvedWorkMode !== "remote" &&
          approvedWorkMode !== "field"
        ) {
          setMachine((prev) => ({
            ...prev,
            confirmedState: "Location Unverified",
            candidateState: "Location Unverified",
          }));
          void dispatchServerEvent("location_unverified", null);
          scheduleNext();
          return;
        }

        if (!navigator.onLine) {
          scheduleNext();
          return;
        }
        if (backoffRef.current > 0) {
          backoffRef.current -= 1;
          scheduleNext();
          return;
        }

        const coords = latestCoordsRef.current;
        try {
          const res = await fetch("/api/attendance/heartbeat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orgId,
              eventId: crypto.randomUUID(),
              lat: coords?.lat ?? null,
              lng: coords?.lng ?? null,
              accuracy: coords?.accuracy ?? null,
              candidateState: machineRef.current.candidateState,
              deviceSessionId,
              observedAt: lastObs ? new Date(lastObs).toISOString() : null,
            }),
          });
          if (res.ok) {
            const body = await res.json().catch(() => ({}));
            if (body?.status === "no_open_session") {
              router.refresh();
              return;
            }
            backoffRef.current = 0;
            setLastServerSyncAtMs(Date.now());
          } else {
            backoffRef.current = 2;
          }
        } catch {
          backoffRef.current = 2;
        }

        scheduleNext();
      }, delay);
    };

    scheduleNext();

    return () => {
      cancelled = true;
      clearInterval(localFreshnessTimer);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [
    hasActiveSession,
    isCheckedOut,
    isLeaderTab,
    effectivePolicy.heartbeat_interval_seconds,
    effectivePolicy.gps_freshness_seconds,
    effectivePolicy.unverified_warning_seconds,
    orgId,
    deviceSessionId,
    approvedWorkMode,
    permission,
    handleObservation,
    handleGeoError,
    dispatchServerEvent,
    router,
  ]);

  const syncStatus: SyncStatusLabel = !isOnline
    ? "Offline"
    : syncPending
      ? "Pending Synchronization"
      : machine.confirmedState === "Location Unverified" || machine.confirmedState === "GPS Unavailable"
        ? "Location Unverified"
        : hasActiveSession && !isCheckedOut
          ? "Live Monitoring"
          : "Synced";

  const snapshot: AttendanceLocationSnapshot = {
    permission,
    confirmedState: machine.confirmedState,
    candidateState: machine.candidateState,
    locationName: machine.lastLocationName,
    nearestOfficeName: machine.nearestOfficeName,
    assignedOfficeId: resolvedAssignedOffice?.id ?? assignedOfficeId ?? null,
    assignedOfficeName: resolvedAssignedOffice?.name ?? propAssignedOfficeName ?? machine.nearestOfficeName ?? null,
    assignedOfficeDistanceMeters,
    lastConfirmedLocation: machine.lastConfirmedLocation,
    confidence: machine.confidence,
    distanceMeters: machine.lastDistanceMeters,
    accuracyMeters: machine.lastAccuracyMeters,
    effectiveEntryRadiusMeters: effectiveRadii.entry,
    effectiveExitRadiusMeters: effectiveRadii.exit,
    effectiveMaxAccuracyMeters: effectiveRadii.accuracy,
    lastVerifiedAtMs: machine.lastFreshObservationAtMs,
    lastServerSyncAtMs,
    nextHeartbeatAtMs,
    syncStatus,
    latestCoords,
    filteredCoords,
    adaptive,
    verificationMethod: adaptive?.verificationMethod ?? (mobileVerifiedUntilMs && Date.now() < mobileVerifiedUntilMs ? "mobile_verify" : "none"),
    officeConfigVersion,
    mobileVerifiedUntilMs,
    isStale,
    isRetryingLocation,
    isOnline,
    isPageVisible,
    isLeaderTab,
    deviceSessionId,
    errorMessage,
    requestLocationNow,
    applyMobileVerification,
  };

  return (
    <AttendanceLocationContext.Provider value={snapshot}>
      {children}
    </AttendanceLocationContext.Provider>
  );
}
