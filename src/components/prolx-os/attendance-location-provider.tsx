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
import {
  computeJitteredHeartbeatDelay,
  DEFAULT_ENTRY_RADIUS_M,
  DEFAULT_EXIT_RADIUS_M,
  DEFAULT_MAX_GPS_ACCURACY_M,
  ENTRY_CONFIRMATION_SECONDS,
  EXIT_CONFIRMATION_SECONDS,
  EXTENDED_UNVERIFIED_MS,
  GPS_OBSERVATION_FRESHNESS_MS,
  HEARTBEAT_INTERVAL_MS,
  HEARTBEAT_STALE_WARNING_MS,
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
  lastConfirmedLocation: string | null;
  confidence: "high" | "medium" | "uncertain" | "unavailable";
  distanceMeters: number | null;
  accuracyMeters: number | null;
  lastVerifiedAtMs: number | null;
  lastServerSyncAtMs: number | null;
  nextHeartbeatAtMs: number | null;
  syncStatus: SyncStatusLabel;
  latestCoords: { lat: number; lng: number; accuracy: number } | null;
  isStale: boolean;
  isOnline: boolean;
  isPageVisible: boolean;
  isLeaderTab: boolean;
  deviceSessionId: string;
  errorMessage: string | null;
  requestLocationNow: () => void;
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
  policy?: Partial<AttendancePolicy30> | null;
  hasActiveSession: boolean;
  isCheckedOut: boolean;
  approvedWorkMode?: "office" | "wfh" | "field" | "remote";
  initialLocationState?: LocationVerificationState;
  initialLastSyncIso?: string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const effectivePolicy = useMemo(() => ({ ...DEFAULT_POLICY, ...(policy ?? {}) }), [policy]);
  const [deviceSessionId] = useState(() => getOrCreateDeviceSessionId());
  const [permission, setPermission] = useState<LocationPermissionStatus>("unknown");
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const [isPageVisible, setIsPageVisible] = useState(() =>
    typeof document !== "undefined" ? document.visibilityState === "visible" : true
  );
  const [isLeaderTab, setIsLeaderTab] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [latestCoords, setLatestCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [isStale, setIsStale] = useState(false);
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
  const watchIdRef = useRef<number | null>(null);
  const inFlightTransitionRef = useRef<boolean>(false);
  const autoCheckinAttemptedRef = useRef<boolean>(false);
  const backoffRef = useRef<number>(0);
  const sessionActiveRef = useRef<boolean>(hasActiveSession);
  sessionActiveRef.current = hasActiveSession;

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
        }).catch(() => { });
      } finally {
        inFlightTransitionRef.current = false;
        setSyncPending(false);
      }
    },
    [orgId, deviceSessionId, effectivePolicy.reset_generation, router]
  );

  const handleObservation = useCallback(
    (pos: GeolocationPosition) => {
      const obs: GpsObservation = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyMeters: pos.coords.accuracy,
        timestampMs: pos.timestamp || Date.now(),
      };
      setPermission("granted");
      setErrorMessage(null);
      setIsStale(false);
      setLatestCoords({
        lat: obs.latitude,
        lng: obs.longitude,
        accuracy: Math.round(obs.accuracyMeters),
      });

      const evaluation = evaluateGeofence(obs, locations, effectivePolicy);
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
        if (sessionActiveRef.current && effectivePolicy.auto_reentry_detection && machineRef.current.confirmedState === "Outside Office") {
          void dispatchServerEvent("office_reentry", obs, {
            effective_at: new Date(action.effectiveAtMs).toISOString(),
            confirmed_at: new Date(action.confirmedAtMs).toISOString(),
          });
        } else if (sessionActiveRef.current && machineRef.current.confirmedState === "Location Unverified") {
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
    [locations, effectivePolicy, isCheckedOut, approvedWorkMode, isLeaderTab, dispatchServerEvent]
  );

  const handleGeoError = useCallback((err: GeolocationPositionError) => {
    if (err.code === err.PERMISSION_DENIED) {
      setPermission("denied");
      setErrorMessage("Location permission was denied. Enable it in browser settings or use correction requests.");
      setMachine((prev) => ({
        ...prev,
        confirmedState: "Permission Required",
        candidateState: "Permission Required",
      }));
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      setErrorMessage("GPS position is currently unavailable.");
      setMachine((prev) => ({
        ...prev,
        confirmedState: "GPS Unavailable",
        candidateState: "GPS Unavailable",
      }));
    } else {
      setErrorMessage("Location request timed out. Retrying...");
    }
  }, []);

  const startWatcher = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setPermission("unsupported");
      return;
    }
    if (watchIdRef.current !== null) return;

    setMachine((prev) =>
      prev.confirmedState === "Waiting for Location" || prev.confirmedState === "Permission Required"
        ? { ...prev, confirmedState: "Verifying Location", candidateState: "Verifying Location" }
        : prev
    );

    navigator.geolocation.getCurrentPosition(handleObservation, handleGeoError, {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 10000,
    });

    watchIdRef.current = navigator.geolocation.watchPosition(handleObservation, handleGeoError, {
      enableHighAccuracy: false,
      timeout: 15000,
      maximumAge: 30000,
    });
  }, [handleObservation, handleGeoError]);

  const stopWatcher = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  // Multi-tab leader election via BroadcastChannel
  useEffect(() => {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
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

    return () => {
      clearInterval(interval);
      bc.close();
    };
  }, [orgId, isLeaderTab]);

  // Automatic permission check & watcher lifecycle (stops immediately on checkout!)
  useEffect(() => {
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
            startWatcher();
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
            if (permStatus.state === "granted") startWatcher();
            else stopWatcher();
          };
          return;
        } catch {
          // Fallback if Permissions API is unavailable
        }
      }
      startWatcher();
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
    const onOnline = () => {
      setIsOnline(true);
      void flushOfflineAttendanceQueue(orgId, effectivePolicy.reset_generation);
      if (permission === "granted" && (!isCheckedOut || hasActiveSession)) {
        navigator.geolocation?.getCurrentPosition(handleObservation, handleGeoError, {
          enableHighAccuracy: true,
          timeout: 10000,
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
          timeout: 10000,
          maximumAge: 5000,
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
  useEffect(() => {
    if (!hasActiveSession || isCheckedOut || !isLeaderTab) {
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
        // Request a local fresh GPS observation without hitting the server
        if (permission === "granted" && document.visibilityState === "visible") {
          navigator.geolocation?.getCurrentPosition(handleObservation, handleGeoError, {
            enableHighAccuracy: false,
            timeout: 10000,
            maximumAge: 10000,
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

        try {
          const res = await fetch("/api/attendance/heartbeat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orgId,
              eventId: crypto.randomUUID(),
              lat: latestCoords?.lat ?? null,
              lng: latestCoords?.lng ?? null,
              accuracy: latestCoords?.accuracy ?? null,
              candidateState: machineRef.current.candidateState,
              deviceSessionId,
              observedAt: lastObs ? new Date(lastObs).toISOString() : null,
            }),
          });
          if (res.ok) {
            const body = await res.json().catch(() => ({}));
            if (body?.status === "no_open_session") {
              // Server says session is closed; refresh once so UI syncs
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
    latestCoords,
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
    lastConfirmedLocation: machine.lastConfirmedLocation,
    confidence: machine.confidence,
    distanceMeters: machine.lastDistanceMeters,
    accuracyMeters: machine.lastAccuracyMeters,
    lastVerifiedAtMs: machine.lastFreshObservationAtMs,
    lastServerSyncAtMs,
    nextHeartbeatAtMs,
    syncStatus,
    latestCoords,
    isStale,
    isOnline,
    isPageVisible,
    isLeaderTab,
    deviceSessionId,
    errorMessage,
    requestLocationNow: startWatcher,
  };

  return (
    <AttendanceLocationContext.Provider value={snapshot}>
      {children}
    </AttendanceLocationContext.Provider>
  );
}
