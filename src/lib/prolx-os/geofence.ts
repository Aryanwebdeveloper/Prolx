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

/**
 * Accuracy-aware circular geofence evaluation across all authorized locations.
 * - Strong inside: distance + reported accuracy <= entry_radius_m
 * - Strong outside: distance - reported accuracy >= exit_radius_m
 * - Otherwise: boundary_uncertain (prevents GPS drift false transitions)
 */
export function evaluateGeofence(
  obs: GpsObservation,
  locations: AuthorizedWorkLocation[],
  policy: Pick<AttendancePolicy30, "entry_radius_m" | "exit_radius_m" | "gps_accuracy_m">
): GeofenceEvaluation {
  const activeWithCoords = locations.filter(
    (loc) => loc.active && loc.latitude !== null && loc.longitude !== null
  );

  if (activeWithCoords.length === 0) {
    return {
      classification: "no_locations",
      location: null,
      distanceMeters: null,
      accuracyMeters: obs.accuracyMeters,
      effectiveEntryRadius: policy.entry_radius_m,
      effectiveExitRadius: Math.max(policy.exit_radius_m, policy.entry_radius_m),
    };
  }

  let bestLocation: AuthorizedWorkLocation | null = null;
  let bestDistance = Infinity;

  for (const loc of activeWithCoords) {
    const dist = haversineDistanceMeters(
      obs.latitude,
      obs.longitude,
      Number(loc.latitude),
      Number(loc.longitude)
    );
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
    // If clearly far outside even accounting for reported uncertainty (e.g. 35,018m - 131m >= 200m),
    // classify as distant_outside_low_accuracy instead of Boundary / Rechecking.
    if (bestDistance - obs.accuracyMeters >= exitRadius) {
      return {
        classification: "distant_outside_low_accuracy",
        location: chosen,
        distanceMeters: Math.round(bestDistance),
        accuracyMeters: Math.round(obs.accuracyMeters),
        effectiveEntryRadius: entryRadius,
        effectiveExitRadius: exitRadius,
      };
    }
    return {
      classification: "low_accuracy",
      location: chosen,
      distanceMeters: Math.round(bestDistance),
      accuracyMeters: Math.round(obs.accuracyMeters),
      effectiveEntryRadius: entryRadius,
      effectiveExitRadius: exitRadius,
    };
  }

  if (bestDistance + obs.accuracyMeters <= entryRadius) {
    return {
      classification: "strong_inside",
      location: chosen,
      distanceMeters: Math.round(bestDistance),
      accuracyMeters: Math.round(obs.accuracyMeters),
      effectiveEntryRadius: entryRadius,
      effectiveExitRadius: exitRadius,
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
    };
  }

  return {
    classification: "boundary_uncertain",
    location: chosen,
    distanceMeters: Math.round(bestDistance),
    accuracyMeters: Math.round(obs.accuracyMeters),
    effectiveEntryRadius: entryRadius,
    effectiveExitRadius: exitRadius,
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

/**
 * Deterministic accuracy-aware geofence state machine.
 * Requires >= 2 fresh, sufficiently accurate observations spanning the configured confirmation duration
 * before confirming an entry or exit transition. Prevents single-sample GPS drift flips.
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

  // Reject stale/duplicate timestamps so one cached GPS coordinate cannot satisfy a multi-minute window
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
    lastLocationId: isStrongInside ? (evaluation.location?.id ?? null) : null,
    lastLocationName: isStrongInside ? (evaluation.location?.name ?? null) : null,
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

  if (evaluation.classification === "distant_outside_low_accuracy") {
    return {
      next: {
        ...base,
        confirmedState:
          ctx.confirmedState === "Inside Office"
            ? "Location Unverified"
            : "Outside Office — Verification Pending",
        candidateState: "Outside Office — Verification Pending",
      },
      action: { type: "none" },
    };
  }

  if (evaluation.classification === "low_accuracy") {
    return {
      next: {
        ...base,
        candidateState: "Location Unverified",
      },
      action: { type: "none" },
    };
  }

  if (evaluation.classification === "boundary_uncertain") {
    // True boundary uncertainty (accurate GPS between entryRadius and exitRadius).
    return {
      next: {
        ...base,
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
          candidateState: "Inside Office",
          candidateStartedAtMs: null,
          candidateObservationCount: 0,
        },
        action: { type: "none" },
      };
    }

    // Initial verification before any confirmed state -> immediate verification once strong_inside
    if (
      ctx.confirmedState === "Waiting for Location" ||
      ctx.confirmedState === "Verifying Location" ||
      ctx.confirmedState === "Permission Required" ||
      ctx.confirmedState === "GPS Unavailable" ||
      ctx.confirmedState === "Location Unverified"
    ) {
      return {
        next: {
          ...base,
          confirmedState: "Inside Office",
          candidateState: "Inside Office",
          candidateStartedAtMs: null,
          candidateObservationCount: 0,
        },
        action: {
          type: "confirmed_entry",
          effectiveAtMs: nowMs,
          confirmedAtMs: nowMs,
          location: evaluation.location,
        },
      };
    }

    // Returning from Outside Office -> require entry_confirmation_seconds & >= minObs fresh observations
    const startedAt =
      ctx.candidateState === "Entry Pending" && ctx.candidateStartedAtMs !== null
        ? ctx.candidateStartedAtMs
        : nowMs;
    const count =
      ctx.candidateState === "Entry Pending" ? ctx.candidateObservationCount + 1 : 1;
    const elapsedSec = (nowMs - startedAt) / 1000;

    if (count >= minObs && elapsedSec >= policy.entry_confirmation_seconds) {
      return {
        next: {
          ...base,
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

  // strong_outside
  const firstOutside = ctx.firstReliableOutsideAtMs ?? nowMs;
  base.firstReliableOutsideAtMs = firstOutside;

  if (ctx.confirmedState === "Outside Office") {
    return {
      next: {
        ...base,
        candidateState: "Outside Office",
        candidateStartedAtMs: null,
        candidateObservationCount: 0,
      },
      action: { type: "none" },
    };
  }

  // If not checked in yet and initial observation is outside, mark Outside Office immediately
  if (
    !options.hasActiveSession &&
    (ctx.confirmedState === "Waiting for Location" ||
      ctx.confirmedState === "Verifying Location" ||
      ctx.confirmedState === "Permission Required" ||
      ctx.confirmedState === "GPS Unavailable")
  ) {
    return {
      next: {
        ...base,
        confirmedState: "Outside Office",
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

  if (count >= minObs && elapsedSec >= policy.exit_confirmation_seconds) {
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
    return "Outside Office — Unverified";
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


