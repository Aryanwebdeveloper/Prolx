import type {
  AttendancePolicy30,
  AuthorizedWorkLocation,
  GeofenceEvaluation,
  GpsObservation,
  LocationVerificationState,
} from "./attendance-types";

/**
 * Haversine distance in metres between two WGS-84 coordinates.
 */
export function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type OfficeGeofenceValidationResult = {
  valid: boolean;
  errors: string[];
  warnings: string[];
  likelySwappedLatLng: boolean;
};

/**
 * Validates office coordinates, radii (metres, never km), GPS accuracy threshold,
 * and entry/exit confirmation durations before persisting official office geofences.
 */
export function validateOfficeGeofenceInput(input: {
  latitude: number | null | undefined;
  longitude: number | null | undefined;
  entryRadiusMeters: number;
  exitRadiusMeters: number;
  gpsAccuracyMeters: number;
  entryConfirmationSeconds?: number;
  exitConfirmationSeconds?: number;
  capturedAccuracyMeters?: number | null;
  allowLowAccuracySave?: boolean;
}): OfficeGeofenceValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let likelySwappedLatLng = false;

  const lat = input.latitude;
  const lng = input.longitude;

  if (lat === null || lat === undefined || !Number.isFinite(lat)) {
    errors.push("Latitude is required and must be a valid decimal coordinate.");
  } else if (lat < -90 || lat > 90) {
    if (lng !== null && lng !== undefined && Math.abs(lng) <= 90 && Math.abs(lat) <= 180) {
      likelySwappedLatLng = true;
      errors.push("Latitude is outside [-90, 90]. Latitude and longitude appear to be reversed.");
    } else {
      errors.push("Latitude must be between -90 and 90 degrees.");
    }
  } else if (Math.abs(lat) < 0.0001 && lng !== null && lng !== undefined && Math.abs(lng) < 0.0001) {
    errors.push("Coordinates (0, 0) are invalid for an office geofence.");
  }

  if (lng === null || lng === undefined || !Number.isFinite(lng)) {
    errors.push("Longitude is required and must be a valid decimal coordinate.");
  } else if (lng < -180 || lng > 180) {
    errors.push("Longitude must be between -180 and 180 degrees.");
  }

  // Detect reversed South Asia / Pakistan coordinates (e.g. lat ~60-78, lng ~23-37)
  if (
    lat !== null &&
    lat !== undefined &&
    lng !== null &&
    lng !== undefined &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 60 &&
    lat <= 80 &&
    lng >= 23 &&
    lng <= 38
  ) {
    likelySwappedLatLng = true;
    warnings.push(
      `Coordinates (${lat}, ${lng}) look reversed for Pakistan (expected latitude ~24–37° N, longitude ~61–77° E).`
    );
  }

  if (!Number.isFinite(input.entryRadiusMeters) || input.entryRadiusMeters < 25 || input.entryRadiusMeters > 2000) {
    if (input.entryRadiusMeters > 0 && input.entryRadiusMeters < 25) {
      errors.push("Entry radius must be specified in metres (25m–2000m), not kilometres.");
    } else {
      errors.push("Entry radius must be between 25 and 2000 metres.");
    }
  }

  if (!Number.isFinite(input.exitRadiusMeters) || input.exitRadiusMeters < 40 || input.exitRadiusMeters > 3000) {
    errors.push("Exit radius must be between 40 and 3000 metres.");
  } else if (Number.isFinite(input.entryRadiusMeters) && input.exitRadiusMeters <= input.entryRadiusMeters) {
    errors.push("Exit radius must be strictly greater than entry radius (e.g. 150m entry / 200m exit) to prevent boundary bounce.");
  }

  if (!Number.isFinite(input.gpsAccuracyMeters) || input.gpsAccuracyMeters < 10 || input.gpsAccuracyMeters > 500) {
    errors.push("GPS accuracy threshold must be between 10 and 500 metres.");
  }

  if (input.entryConfirmationSeconds !== undefined) {
    if (
      !Number.isFinite(input.entryConfirmationSeconds) ||
      input.entryConfirmationSeconds < 5 ||
      input.entryConfirmationSeconds > 600
    ) {
      errors.push("Entry confirmation duration must be between 5 and 600 seconds.");
    }
  }

  if (input.exitConfirmationSeconds !== undefined) {
    if (
      !Number.isFinite(input.exitConfirmationSeconds) ||
      input.exitConfirmationSeconds < 10 ||
      input.exitConfirmationSeconds > 900
    ) {
      errors.push("Exit confirmation duration must be between 10 and 900 seconds.");
    }
  }

  if (
    input.capturedAccuracyMeters !== null &&
    input.capturedAccuracyMeters !== undefined &&
    Number.isFinite(input.capturedAccuracyMeters)
  ) {
    if (input.capturedAccuracyMeters > Math.max(input.gpsAccuracyMeters, 75) && !input.allowLowAccuracySave) {
      errors.push(
        `Captured GPS accuracy (±${Math.round(input.capturedAccuracyMeters)}m) exceeds the reliable threshold (±${input.gpsAccuracyMeters}m). Recapture near a window/outdoors or explicitly confirm manual coordinate verification.`
      );
    } else if (input.capturedAccuracyMeters > input.gpsAccuracyMeters) {
      warnings.push(
        `Captured GPS accuracy is ±${Math.round(input.capturedAccuracyMeters)}m (threshold ±${input.gpsAccuracyMeters}m).`
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    likelySwappedLatLng,
  };
}

/**
 * Accuracy-aware circular geofence evaluation across all authorized locations (in metres).
 * - Strong inside: distance + reported accuracy <= entry_radius_m (or distance <= entry_radius_m * 0.6 when accuracy <= maxAccuracy)
 * - Strong outside: accuracy <= maxAccuracy AND distance - reported accuracy >= exit_radius_m
 * - Poor accuracy (accuracy > maxAccuracy): low_accuracy or distant_outside_low_accuracy (NEVER confirmed strong_outside)
 * - Otherwise: boundary_uncertain (prevents GPS drift false transitions)
 */
export function evaluateGeofence(
  obs: GpsObservation,
  locations: AuthorizedWorkLocation[],
  policy: Pick<AttendancePolicy30, "entry_radius_m" | "exit_radius_m" | "gps_accuracy_m">,
  options: { assignedOfficeId?: string | null } = {}
): GeofenceEvaluation & {
  assignedOfficeDistanceMeters?: number | null;
  assignedOfficeName?: string | null;
} {
  const activeWithCoords = locations.filter(
    (loc) =>
      loc.active &&
      loc.latitude !== null &&
      loc.longitude !== null &&
      Number.isFinite(Number(loc.latitude)) &&
      Number.isFinite(Number(loc.longitude))
  );

  if (activeWithCoords.length === 0) {
    return {
      classification: "no_locations",
      location: null,
      distanceMeters: null,
      accuracyMeters: Math.round(obs.accuracyMeters),
      effectiveEntryRadius: policy.entry_radius_m,
      effectiveExitRadius: Math.max(policy.exit_radius_m, policy.entry_radius_m),
      assignedOfficeDistanceMeters: null,
      assignedOfficeName: null,
    };
  }

  let bestLocation: AuthorizedWorkLocation | null = null;
  let bestDistance = Infinity;
  let assignedDistance: number | null = null;
  let assignedName: string | null = null;

  for (const loc of activeWithCoords) {
    const dist = haversineDistanceMeters(
      obs.latitude,
      obs.longitude,
      Number(loc.latitude),
      Number(loc.longitude)
    );
    if (
      (options.assignedOfficeId && loc.id === options.assignedOfficeId) ||
      (!options.assignedOfficeId && loc.is_assigned)
    ) {
      assignedDistance = Math.round(dist);
      assignedName = loc.name;
    }
    if (dist < bestDistance) {
      bestDistance = dist;
      bestLocation = loc;
    }
  }

  const chosen = bestLocation!;
  const entryRadius = chosen.entry_radius_m || policy.entry_radius_m;
  const exitRadius = Math.max(chosen.exit_radius_m || policy.exit_radius_m, entryRadius);
  const maxAccuracy = chosen.gps_accuracy_m || policy.gps_accuracy_m || 50;

  if (obs.accuracyMeters > maxAccuracy) {
    if (bestDistance - obs.accuracyMeters >= exitRadius) {
      return {
        classification: "distant_outside_low_accuracy",
        location: chosen,
        distanceMeters: Math.round(bestDistance),
        accuracyMeters: Math.round(obs.accuracyMeters),
        effectiveEntryRadius: entryRadius,
        effectiveExitRadius: exitRadius,
        assignedOfficeDistanceMeters: assignedDistance,
        assignedOfficeName: assignedName,
      };
    }
    // Level 2/3 Adaptive Indoor GPS Verification:
    // When reported uncertainty is <= 150m AND the entire uncertainty envelope (distance + accuracy)
    // fits strictly inside the authorized entry radius (e.g. 18m + 129m = 147m <= 150m),
    // treat as a valid indoor candidate (still subject to multi-sample confirmation in stepGeofenceMachine).
    // Boundary-overlapping samples (e.g. 109m + 129m = 238m > 150m) remain low_accuracy / unverified.
    if (obs.accuracyMeters <= 150 && bestDistance + obs.accuracyMeters <= entryRadius) {
      return {
        classification: "strong_inside",
        location: chosen,
        distanceMeters: Math.round(bestDistance),
        accuracyMeters: Math.round(obs.accuracyMeters),
        effectiveEntryRadius: entryRadius,
        effectiveExitRadius: exitRadius,
        assignedOfficeDistanceMeters: assignedDistance,
        assignedOfficeName: assignedName,
      };
    }
    return {
      classification: "low_accuracy",
      location: chosen,
      distanceMeters: Math.round(bestDistance),
      accuracyMeters: Math.round(obs.accuracyMeters),
      effectiveEntryRadius: entryRadius,
      effectiveExitRadius: exitRadius,
      assignedOfficeDistanceMeters: assignedDistance,
      assignedOfficeName: assignedName,
    };
  }

  // Inside check: either conservative circle (dist + acc <= entryRadius) OR center is well inside core office zone (dist <= entryRadius * 0.65) with acceptable accuracy
  if (bestDistance + obs.accuracyMeters <= entryRadius || bestDistance <= entryRadius * 0.65) {
    return {
      classification: "strong_inside",
      location: chosen,
      distanceMeters: Math.round(bestDistance),
      accuracyMeters: Math.round(obs.accuracyMeters),
      effectiveEntryRadius: entryRadius,
      effectiveExitRadius: exitRadius,
      assignedOfficeDistanceMeters: assignedDistance,
      assignedOfficeName: assignedName,
    };
  }

  if (bestDistance - obs.accuracyMeters >= exitRadius) {
    return {
      classification: "strong_outside",
      location: chosen,
      distanceMeters: Math.round(bestDistance),
      accuracyMeters: Math.round(obs.accuracyMeters),
      effectiveEntryRadius: entryRadius,
      effectiveExitRadius: exitRadius,
      assignedOfficeDistanceMeters: assignedDistance,
      assignedOfficeName: assignedName,
    };
  }

  return {
    classification: "boundary_uncertain",
    location: chosen,
    distanceMeters: Math.round(bestDistance),
    accuracyMeters: Math.round(obs.accuracyMeters),
    effectiveEntryRadius: entryRadius,
    effectiveExitRadius: exitRadius,
    assignedOfficeDistanceMeters: assignedDistance,
    assignedOfficeName: assignedName,
  };
}

export type GeofenceMachineContext = {
  confirmedState: LocationVerificationState;
  candidateState: LocationVerificationState;
  candidateStartedAtMs: number | null;
  candidateObservationCount: number;
  lastFreshObservationAtMs: number | null;
  lastReliableInsideAtMs: number | null;
  firstReliableOutsideAtMs: number | null;
  lastLocationId: string | null;
  lastLocationName: string | null;
  nearestOfficeId: string | null;
  nearestOfficeName: string | null;
  lastConfirmedLocation: string | null;
  confidence: "high" | "medium" | "uncertain" | "unavailable";
  lastDistanceMeters: number | null;
  lastAccuracyMeters: number | null;
};

export type GeofenceTransitionAction =
  | { type: "none" }
  | {
      type: "confirmed_entry";
      effectiveAtMs: number;
      confirmedAtMs: number;
      location: AuthorizedWorkLocation | null;
    }
  | {
      type: "confirmed_exit";
      effectiveAtMs: number;
      confirmedAtMs: number;
      lastReliableInsideAtMs: number | null;
      firstReliableOutsideAtMs: number | null;
    };

export function createInitialGeofenceContext(
  initialState: LocationVerificationState = "Waiting for Location"
): GeofenceMachineContext {
  return {
    confirmedState: initialState,
    candidateState: initialState,
    candidateStartedAtMs: null,
    candidateObservationCount: 0,
    lastFreshObservationAtMs: null,
    lastReliableInsideAtMs: null,
    firstReliableOutsideAtMs: null,
    lastLocationId: null,
    lastLocationName: null,
    nearestOfficeId: null,
    nearestOfficeName: null,
    lastConfirmedLocation: null,
    confidence: "unavailable",
    lastDistanceMeters: null,
    lastAccuracyMeters: null,
  };
}

const UNCONFIRMED_INITIAL_STATES: ReadonlySet<LocationVerificationState> = new Set<LocationVerificationState>([
  "Waiting for Location",
  "Verifying Location",
  "Permission Required",
  "GPS Unavailable",
  "Location Unverified",
]);

/**
 * Deterministic accuracy-aware geofence state machine.
 * - Requires >= 2 fresh, reliable observations before confirming entry or exit transitions.
 * - Never classifies poor GPS accuracy as confirmed Outside Office (displays Location Unverified).
 * - Fast initial acquisition: confirms Inside Office as soon as 2 fresh strong_inside observations arrive
 *   (or within entry_confirmation_seconds = 10s default when returning from Outside Office).
 * - Exit confirmation: requires >= 2 fresh strong_outside observations spanning exit_confirmation_seconds (60s default).
 */
export function stepGeofenceMachine(
  ctx: GeofenceMachineContext,
  obs: GpsObservation,
  evaluation: GeofenceEvaluation,
  policy: Pick<
    AttendancePolicy30,
    | "entry_confirmation_seconds"
    | "exit_confirmation_seconds"
    | "effective_transition_policy"
  >,
  options: {
    minObservations?: number;
    hasActiveSession?: boolean;
    approvedWorkMode?: "office" | "wfh" | "field" | "remote";
  } = {}
): { next: GeofenceMachineContext; action: GeofenceTransitionAction } {
  const minObs = options.minObservations ?? 2;
  const nowMs = obs.timestampMs;

  // Reject stale/duplicate timestamps so one cached GPS coordinate cannot satisfy a multi-observation window
  if (ctx.lastFreshObservationAtMs !== null && nowMs <= ctx.lastFreshObservationAtMs) {
    return { next: ctx, action: { type: "none" } };
  }

  // Approved remote / outdoor duty overrides physical office geofence requirement
  if (options.approvedWorkMode === "wfh" || options.approvedWorkMode === "remote") {
    return {
      next: {
        ...ctx,
        confirmedState: "Approved Remote Work",
        candidateState: "Approved Remote Work",
        lastFreshObservationAtMs: nowMs,
        lastAccuracyMeters: evaluation.accuracyMeters,
        lastDistanceMeters: evaluation.distanceMeters,
        lastLocationId: evaluation.location?.id ?? ctx.lastLocationId,
        lastLocationName: "Work From Home",
        lastConfirmedLocation: "Work From Home",
        confidence: "high",
      },
      action: { type: "none" },
    };
  }

  if (options.approvedWorkMode === "field") {
    return {
      next: {
        ...ctx,
        confirmedState: "Approved Outdoor Duty",
        candidateState: "Approved Outdoor Duty",
        lastFreshObservationAtMs: nowMs,
        lastAccuracyMeters: evaluation.accuracyMeters,
        lastDistanceMeters: evaluation.distanceMeters,
        lastLocationId: evaluation.location?.id ?? ctx.lastLocationId,
        lastLocationName: "Official Field Work",
        lastConfirmedLocation: "Official Field Work",
        confidence: "high",
      },
      action: { type: "none" },
    };
  }

  const isStrongInside = evaluation.classification === "strong_inside";
  const isStrongOutside = evaluation.classification === "strong_outside";
  const base: GeofenceMachineContext = {
    ...ctx,
    lastFreshObservationAtMs: nowMs,
    lastDistanceMeters: evaluation.distanceMeters,
    lastAccuracyMeters: evaluation.accuracyMeters,
    nearestOfficeId: evaluation.location?.id ?? ctx.nearestOfficeId,
    nearestOfficeName: evaluation.location?.name ?? ctx.nearestOfficeName,
    lastLocationId: isStrongInside ? (evaluation.location?.id ?? null) : ctx.confirmedState === "Inside Office" ? ctx.lastLocationId : null,
    lastLocationName: isStrongInside ? (evaluation.location?.name ?? null) : ctx.confirmedState === "Inside Office" ? ctx.lastLocationName : null,
    lastConfirmedLocation: isStrongInside
      ? (evaluation.location?.name ?? ctx.lastConfirmedLocation)
      : ctx.lastConfirmedLocation,
    confidence:
      isStrongInside || isStrongOutside
        ? "high"
        : evaluation.classification === "no_locations"
          ? "unavailable"
          : "uncertain",
  };

  // Poor GPS accuracy is NEVER confirmed as Outside Office
  if (evaluation.classification === "distant_outside_low_accuracy") {
    return {
      next: {
        ...base,
        confirmedState: "Location Unverified",
        candidateState: "Outside Office — Verification Pending",
        lastLocationId: null,
        lastLocationName: null,
      },
      action: { type: "none" },
    };
  }

  if (evaluation.classification === "low_accuracy") {
    return {
      next: {
        ...base,
        confirmedState: UNCONFIRMED_INITIAL_STATES.has(ctx.confirmedState)
          ? "Location Unverified"
          : ctx.confirmedState,
        candidateState: "Location Unverified",
      },
      action: { type: "none" },
    };
  }

  if (evaluation.classification === "boundary_uncertain") {
    return {
      next: {
        ...base,
        confirmedState: UNCONFIRMED_INITIAL_STATES.has(ctx.confirmedState)
          ? "Location Unverified"
          : ctx.confirmedState,
        candidateState: "Boundary / Rechecking",
      },
      action: { type: "none" },
    };
  }

  if (evaluation.classification === "no_locations") {
    return {
      next: {
        ...base,
        confirmedState: "Location Unverified",
        candidateState: "Location Unverified",
      },
      action: { type: "none" },
    };
  }

  if (evaluation.classification === "strong_inside") {
    base.lastReliableInsideAtMs = nowMs;
    base.firstReliableOutsideAtMs = null;

    if (ctx.confirmedState === "Inside Office") {
      return {
        next: {
          ...base,
          lastLocationId: evaluation.location?.id ?? null,
          lastLocationName: evaluation.location?.name ?? null,
          candidateState: "Inside Office",
          candidateStartedAtMs: null,
          candidateObservationCount: 0,
        },
        action: { type: "none" },
      };
    }

    const startedAt =
      ctx.candidateState === "Entry Pending" && ctx.candidateStartedAtMs !== null
        ? ctx.candidateStartedAtMs
        : nowMs;
    const count =
      ctx.candidateState === "Entry Pending" ? ctx.candidateObservationCount + 1 : 1;
    const elapsedSec = (nowMs - startedAt) / 1000;

    // Initial verification before any confirmed Outside state: confirm as soon as >=2 fresh reliable observations arrive (>=2s apart)
    // Returning from confirmed Outside Office: require >=2 fresh observations spanning entry_confirmation_seconds (default 10s)
    const isInitialUnconfirmed = UNCONFIRMED_INITIAL_STATES.has(ctx.confirmedState);
    const requiredEntrySeconds = isInitialUnconfirmed
      ? Math.min(2, policy.entry_confirmation_seconds)
      : policy.entry_confirmation_seconds;

    if (count >= minObs && elapsedSec >= requiredEntrySeconds) {
      return {
        next: {
          ...base,
          lastLocationId: evaluation.location?.id ?? null,
          lastLocationName: evaluation.location?.name ?? null,
          confirmedState: "Inside Office",
          candidateState: "Inside Office",
          candidateStartedAtMs: null,
          candidateObservationCount: 0,
        },
        action: {
          type: "confirmed_entry",
          effectiveAtMs: startedAt,
          confirmedAtMs: nowMs,
          location: evaluation.location,
        },
      };
    }

    return {
      next: {
        ...base,
        candidateState: "Entry Pending",
        candidateStartedAtMs: startedAt,
        candidateObservationCount: count,
      },
      action: { type: "none" },
    };
  }

  // strong_outside (high accuracy GPS outside exitRadius)
  const firstOutside = ctx.firstReliableOutsideAtMs ?? nowMs;
  base.firstReliableOutsideAtMs = firstOutside;

  if (ctx.confirmedState === "Outside Office") {
    return {
      next: {
        ...base,
        lastLocationId: null,
        lastLocationName: null,
        candidateState: "Outside Office",
        candidateStartedAtMs: null,
        candidateObservationCount: 0,
      },
      action: { type: "none" },
    };
  }

  const startedAt =
    ctx.candidateState === "Exit Pending" && ctx.candidateStartedAtMs !== null
      ? ctx.candidateStartedAtMs
      : nowMs;
  const count = ctx.candidateState === "Exit Pending" ? ctx.candidateObservationCount + 1 : 1;
  const elapsedSec = (nowMs - startedAt) / 1000;

  // Before check-in (no active session), still require >=2 fresh observations (~5-10s) so a single initial coarse sample never traps an indoor employee in Outside Office
  const requiredExitSeconds =
    !options.hasActiveSession && UNCONFIRMED_INITIAL_STATES.has(ctx.confirmedState)
      ? Math.min(8, policy.exit_confirmation_seconds)
      : policy.exit_confirmation_seconds;

  if (count >= minObs && elapsedSec >= requiredExitSeconds) {
    let effectiveAtMs = firstOutside;
    if (policy.effective_transition_policy === "confirmation_time") {
      effectiveAtMs = nowMs;
    } else if (
      policy.effective_transition_policy === "midpoint" &&
      ctx.lastReliableInsideAtMs !== null
    ) {
      effectiveAtMs = Math.round((ctx.lastReliableInsideAtMs + firstOutside) / 2);
    }

    return {
      next: {
        ...base,
        lastLocationId: null,
        lastLocationName: null,
        confirmedState: "Outside Office",
        candidateState: "Outside Office",
        candidateStartedAtMs: null,
        candidateObservationCount: 0,
      },
      action: {
        type: "confirmed_exit",
        effectiveAtMs,
        confirmedAtMs: nowMs,
        lastReliableInsideAtMs: ctx.lastReliableInsideAtMs,
        firstReliableOutsideAtMs: firstOutside,
      },
    };
  }

  return {
    next: {
      ...base,
      confirmedState: UNCONFIRMED_INITIAL_STATES.has(ctx.confirmedState)
        ? "Location Unverified"
        : ctx.confirmedState,
      candidateState: "Exit Pending",
      candidateStartedAtMs: startedAt,
      candidateObservationCount: count,
    },
    action: { type: "none" },
  };
}

/**
 * Canonical location display label shared across Staff, HR, CEO, Management,
 * Department Head, detail drawers, event logs, and CSV exports.
 */
export function formatLocationDisplay(params: {
  locationState?: string | null;
  verifiedLocationName?: string | null;
  workMode?: string | null;
}): string {
  const mode = (params.workMode || "office").toLowerCase();
  const state = params.locationState || "";
  const verifiedName = params.verifiedLocationName?.trim() || "";

  if (mode === "wfh" || state === "Approved Remote Work") return "Work From Home";
  if (mode === "field" || state === "Approved Outdoor Duty") return "Official Field Work";
  if (state === "Inside Office" && verifiedName) return verifiedName;
  if (state === "Outside Office") return "Outside Office";
  if (
    state === "Outside Office — Verification Pending" ||
    state === "Outside Office — Unverified" ||
    state === "distant_outside_low_accuracy"
  ) {
    return "Location Unverified";
  }
  if (
    state === "Permission Required" ||
    state === "GPS Unavailable" ||
    state === "Location Unavailable"
  ) {
    return "Location Unavailable";
  }
  if (state === "strong_inside" && verifiedName) return verifiedName;
  if (state === "strong_outside") return "Outside Office";
  return "Location Unverified";
}
