/**
 * Prolx OS 3.2 — Smart Location Refinement & Adaptive Indoor GPS Engine
 *
 * Principles:
 * - Never fabricate improved GPS accuracy by averaging correlated Wi-Fi samples.
 * - Never snap employee coordinates to the office center.
 * - Preserve raw observed coordinates for server validation & audit evidence.
 * - Evaluate distance + reported uncertainty against entry/exit radii with bounded hysteresis.
 * - Never classify distant observations (e.g. km away) as verified inside the office.
 */

export type VerificationLevel = 1 | 2 | 3 | 4 | 5;

export type VerificationMethod =
  | "standard_gps"
  | "refined_gps"
  | "indoor_adaptive"
  | "mobile_verify"
  | "office_qr"
  | "network_assisted"
  | "hr_verified"
  | "none";

export type LocationCandidate =
  | "inside_office"
  | "outside_office"
  | "boundary_uncertain"
  | "weak_evidence"
  | "unreliable";

export type AdaptiveStatusLabel =
  | "Verified — Inside Office"
  | "Refining Location"
  | "Indoor Verification Required"
  | "Near Office — Verification Pending"
  | "Outside Office"
  | "Location Unverified"
  | "Verified Using Mobile"
  | "HR Verified";

export interface AdaptiveLocationPolicy {
  entryRadiusM: number;
  exitRadiusM: number;
  /** Level 1 upper bound (default 50m) */
  standardMaxAccuracyM: number;
  /** Level 2 upper bound (default 100m) */
  refinedMaxAccuracyM: number;
  /** Level 3 upper bound (default 150m) */
  indoorAdaptiveMaxAccuracyM: number;
  /** Level 4 upper bound (default 250m); > 250m is Level 5 unreliable */
  weakMaxAccuracyM: number;
  /** Maximum age of samples kept in refinement buffer (default 45s) */
  sampleWindowMs: number;
  /** Maximum samples retained in refinement buffer */
  maxBufferedSamples: number;
  /** Minimum consistent fresh observations required for Level 2/3 confirmation */
  minConsistentSamples: number;
  /** Maximum plausible speed between consecutive samples for outlier rejection (m/s) */
  maxPlausibleSpeedMps: number;
  /** Bounded grace window when previously verified inside office experiences temporary indoor drift (ms) */
  temporaryUncertaintyGraceMs: number;
}

export const DEFAULT_ADAPTIVE_LOCATION_POLICY: AdaptiveLocationPolicy = {
  entryRadiusM: 150,
  exitRadiusM: 400,
  standardMaxAccuracyM: 50,
  refinedMaxAccuracyM: 100,
  indoorAdaptiveMaxAccuracyM: 150,
  weakMaxAccuracyM: 250,
  sampleWindowMs: 45_000,
  maxBufferedSamples: 8,
  minConsistentSamples: 2,
  maxPlausibleSpeedMps: 45,
  temporaryUncertaintyGraceMs: 300_000,
};

export interface RawGpsObservation {
  lat: number;
  lng: number;
  accuracy: number;
  timestampMs: number;
}

export interface RefinedObservationResult {
  raw: RawGpsObservation;
  /** Median + accuracy-weighted display coordinates (never snapped to office) */
  filteredLat: number;
  filteredLng: number;
  /** Preserved conservative uncertainty — never artificially shrunk below raw accuracy */
  reportedAccuracyM: number;
  sampleCount: number;
  outliersRejected: number;
  isConsistent: boolean;
  spreadMeters: number;
}

export interface AdaptiveClassification {
  level: VerificationLevel;
  candidate: LocationCandidate;
  statusLabel: AdaptiveStatusLabel;
  verificationMethod: VerificationMethod;
  confidence: "high" | "medium" | "low" | "unavailable";
  distanceMeters: number;
  reportedAccuracyM: number;
  upperBoundMeters: number;
  lowerBoundMeters: number;
  canConfirmEntry: boolean;
  canConfirmExit: boolean;
  requiresSupplementalVerification: boolean;
  reason: string;
}

const EARTH_RADIUS_M = 6_371_000;

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Push a new observation into a bounded buffer and compute a display-smoothed estimate
 * using median outlier rejection + inverse-variance weighting without fabricating lower accuracy.
 */
export function refineObservationBuffer(
  history: RawGpsObservation[],
  latest: RawGpsObservation,
  policy: Partial<AdaptiveLocationPolicy> = {}
): { nextBuffer: RawGpsObservation[]; refined: RefinedObservationResult } {
  const cfg = { ...DEFAULT_ADAPTIVE_LOCATION_POLICY, ...policy };
  const cutoff = latest.timestampMs - cfg.sampleWindowMs;

  const recent = history.filter(
    (s) =>
      Number.isFinite(s.lat) &&
      Number.isFinite(s.lng) &&
      Number.isFinite(s.accuracy) &&
      s.timestampMs >= cutoff &&
      s.timestampMs <= latest.timestampMs
  );

  // Reject impossible teleport outliers relative to the immediately preceding sample
  let outliersRejected = 0;
  const accepted: RawGpsObservation[] = [];
  for (const sample of [...recent, latest]) {
    if (accepted.length > 0) {
      const prev = accepted[accepted.length - 1];
      const dtSec = Math.max(1, (sample.timestampMs - prev.timestampMs) / 1000);
      const jumpM = haversineMeters(prev.lat, prev.lng, sample.lat, sample.lng);
      const allowedJump = cfg.maxPlausibleSpeedMps * dtSec + prev.accuracy + sample.accuracy;
      if (jumpM > allowedJump && sample !== latest) {
        outliersRejected++;
        continue;
      }
    }
    accepted.push(sample);
  }

  const nextBuffer = accepted.slice(-cfg.maxBufferedSamples);

  if (nextBuffer.length === 1) {
    return {
      nextBuffer,
      refined: {
        raw: latest,
        filteredLat: latest.lat,
        filteredLng: latest.lng,
        reportedAccuracyM: Math.round(latest.accuracy),
        sampleCount: 1,
        outliersRejected,
        isConsistent: true,
        spreadMeters: 0,
      },
    };
  }

  const medLat = median(nextBuffer.map((s) => s.lat));
  const medLng = median(nextBuffer.map((s) => s.lng));

  // Filter out samples far from the spatial median before computing accuracy-weighted display coordinate
  const inliers = nextBuffer.filter((s) => {
    const distFromMed = haversineMeters(medLat, medLng, s.lat, s.lng);
    const keep = distFromMed <= Math.max(80, s.accuracy * 1.5);
    if (!keep) outliersRejected++;
    return keep;
  });

  const activeSamples = inliers.length > 0 ? inliers : [latest];

  let weightSum = 0;
  let wLat = 0;
  let wLng = 0;
  for (const s of activeSamples) {
    const acc = Math.max(5, s.accuracy);
    const w = 1 / (acc * acc);
    weightSum += w;
    wLat += s.lat * w;
    wLng += s.lng * w;
  }

  const filteredLat = weightSum > 0 ? wLat / weightSum : latest.lat;
  const filteredLng = weightSum > 0 ? wLng / weightSum : latest.lng;

  const spreadMeters = Math.round(
    Math.max(...activeSamples.map((s) => haversineMeters(filteredLat, filteredLng, s.lat, s.lng)))
  );

  // Conservative reported accuracy: NEVER fabricate better accuracy than the latest raw reading
  // (correlated Wi-Fi observations do not reduce true uncertainty by 1/sqrt(N)).
  const reportedAccuracyM = Math.round(latest.accuracy);
  const isConsistent =
    activeSamples.length >= cfg.minConsistentSamples &&
    spreadMeters <= Math.max(60, Math.min(reportedAccuracyM, 150));

  return {
    nextBuffer,
    refined: {
      raw: latest,
      filteredLat,
      filteredLng,
      reportedAccuracyM,
      sampleCount: activeSamples.length,
      outliersRejected,
      isConsistent,
      spreadMeters,
    },
  };
}

export function getVerificationLevel(
  accuracyMeters: number,
  policy: Partial<AdaptiveLocationPolicy> = {}
): VerificationLevel {
  const cfg = { ...DEFAULT_ADAPTIVE_LOCATION_POLICY, ...policy };
  if (accuracyMeters <= cfg.standardMaxAccuracyM) return 1;
  if (accuracyMeters <= cfg.refinedMaxAccuracyM) return 2;
  if (accuracyMeters <= cfg.indoorAdaptiveMaxAccuracyM) return 3;
  if (accuracyMeters <= cfg.weakMaxAccuracyM) return 4;
  return 5;
}

/**
 * Classify an observation using the 5-level adaptive indoor verification model:
 * - Strong inside candidate: distance + accuracy <= entryRadius
 * - Strong outside candidate: distance - accuracy >= exitRadius
 * - Overlapping boundary: evaluated conservatively as boundary uncertainty (never auto-confirmed entry)
 * - Distant observations (e.g. 500m or 35km away): always Outside Office, never inside
 */
export function classifyAdaptiveLocation(params: {
  distanceMeters: number;
  reportedAccuracyM: number;
  sampleCount: number;
  isConsistent: boolean;
  previouslyConfirmedInside?: boolean;
  mobileVerifiedActive?: boolean;
  hrVerifiedActive?: boolean;
  policy?: Partial<AdaptiveLocationPolicy>;
}): AdaptiveClassification {
  const cfg = { ...DEFAULT_ADAPTIVE_LOCATION_POLICY, ...params.policy };
  const distance = Math.max(0, Math.round(params.distanceMeters));
  const accuracy = Math.max(0, Math.round(params.reportedAccuracyM));
  const upperBound = distance + accuracy;
  const lowerBound = Math.max(0, distance - accuracy);
  const level = getVerificationLevel(accuracy, cfg);

  // Override when explicit HR or active Mobile verification is present
  if (params.hrVerifiedActive) {
    return {
      level,
      candidate: "inside_office",
      statusLabel: "HR Verified",
      verificationMethod: "hr_verified",
      confidence: "high",
      distanceMeters: distance,
      reportedAccuracyM: accuracy,
      upperBoundMeters: upperBound,
      lowerBoundMeters: lowerBound,
      canConfirmEntry: true,
      canConfirmExit: false,
      requiresSupplementalVerification: false,
      reason: "Presence verified by authorized HR reviewer.",
    };
  }

  if (params.mobileVerifiedActive) {
    return {
      level,
      candidate: "inside_office",
      statusLabel: "Verified Using Mobile",
      verificationMethod: "mobile_verify",
      confidence: "high",
      distanceMeters: distance,
      reportedAccuracyM: accuracy,
      upperBoundMeters: upperBound,
      lowerBoundMeters: lowerBound,
      canConfirmEntry: true,
      canConfirmExit: false,
      requiresSupplementalVerification: false,
      reason: "Presence verified using fresh authenticated mobile GPS observation.",
    };
  }

  // Strong outside candidate (applies across ALL accuracy levels — adaptive tolerance NEVER marks distant users inside)
  if (lowerBound >= cfg.exitRadiusM) {
    return {
      level,
      candidate: "outside_office",
      statusLabel: "Outside Office",
      verificationMethod: level <= 2 ? "standard_gps" : "indoor_adaptive",
      confidence: level <= 2 ? "high" : "medium",
      distanceMeters: distance,
      reportedAccuracyM: accuracy,
      upperBoundMeters: upperBound,
      lowerBoundMeters: lowerBound,
      canConfirmEntry: false,
      canConfirmExit: true,
      requiresSupplementalVerification: false,
      reason: `Clearly outside office exit radius (${distance}m away, lower bound ${lowerBound}m >= ${cfg.exitRadiusM}m).`,
    };
  }

  // Level 5 — Unreliable (> 250m uncertainty)
  if (level === 5) {
    return {
      level,
      candidate: "unreliable",
      statusLabel: "Location Unverified",
      verificationMethod: "none",
      confidence: "unavailable",
      distanceMeters: distance,
      reportedAccuracyM: accuracy,
      upperBoundMeters: upperBound,
      lowerBoundMeters: lowerBound,
      canConfirmEntry: false,
      canConfirmExit: false,
      requiresSupplementalVerification: true,
      reason: `GPS uncertainty (±${accuracy}m) exceeds ${cfg.weakMaxAccuracyM}m reliability limit. Use Verify Using Mobile.`,
    };
  }

  // Level 4 — Weak location evidence (151–250m)
  if (level === 4) {
    return {
      level,
      candidate: "weak_evidence",
      statusLabel: "Indoor Verification Required",
      verificationMethod: "none",
      confidence: "low",
      distanceMeters: distance,
      reportedAccuracyM: accuracy,
      upperBoundMeters: upperBound,
      lowerBoundMeters: lowerBound,
      canConfirmEntry: false,
      canConfirmExit: false,
      requiresSupplementalVerification: true,
      reason: `Weak indoor GPS accuracy (±${accuracy}m, ${distance}m from office). Confirm with Mobile Verification.`,
    };
  }

  // Level 1 — Standard accurate GPS (<= 50m)
  if (level === 1) {
    if (distance <= cfg.entryRadiusM) {
      return {
        level,
        candidate: "inside_office",
        statusLabel: "Verified — Inside Office",
        verificationMethod: "standard_gps",
        confidence: "high",
        distanceMeters: distance,
        reportedAccuracyM: accuracy,
        upperBoundMeters: upperBound,
        lowerBoundMeters: lowerBound,
        canConfirmEntry: true,
        canConfirmExit: false,
        requiresSupplementalVerification: false,
        reason: `Standard GPS verified inside office (${distance}m away, ±${accuracy}m).`,
      };
    }
    if (distance <= cfg.exitRadiusM && params.previouslyConfirmedInside) {
      return {
        level,
        candidate: "boundary_uncertain",
        statusLabel: "Near Office — Verification Pending",
        verificationMethod: "standard_gps",
        confidence: "medium",
        distanceMeters: distance,
        reportedAccuracyM: accuracy,
        upperBoundMeters: upperBound,
        lowerBoundMeters: lowerBound,
        canConfirmEntry: false,
        canConfirmExit: false,
        requiresSupplementalVerification: false,
        reason: `Within hysteresis buffer (${distance}m; entry ${cfg.entryRadiusM}m, exit ${cfg.exitRadiusM}m).`,
      };
    }
    return {
      level,
      candidate: "outside_office",
      statusLabel: "Outside Office",
      verificationMethod: "standard_gps",
      confidence: "high",
      distanceMeters: distance,
      reportedAccuracyM: accuracy,
      upperBoundMeters: upperBound,
      lowerBoundMeters: lowerBound,
      canConfirmEntry: false,
      canConfirmExit: distance >= cfg.exitRadiusM,
      requiresSupplementalVerification: false,
      reason: `Accurate GPS outside office entry radius (${distance}m away, ±${accuracy}m).`,
    };
  }

  // Level 2 — Refined location (51–100m)
  if (level === 2) {
    if (upperBound <= cfg.entryRadiusM || (distance <= cfg.entryRadiusM * 0.75 && params.isConsistent)) {
      const ready = params.sampleCount >= cfg.minConsistentSamples && params.isConsistent;
      return {
        level,
        candidate: "inside_office",
        statusLabel: ready ? "Verified — Inside Office" : "Refining Location",
        verificationMethod: "refined_gps",
        confidence: ready ? "medium" : "low",
        distanceMeters: distance,
        reportedAccuracyM: accuracy,
        upperBoundMeters: upperBound,
        lowerBoundMeters: lowerBound,
        canConfirmEntry: ready,
        canConfirmExit: false,
        requiresSupplementalVerification: false,
        reason: ready
          ? `Refined location confirmed inside office (${distance}m away, ±${accuracy}m across ${params.sampleCount} fresh observations).`
          : `Collecting fresh consistent observations (${params.sampleCount}/${cfg.minConsistentSamples}, ±${accuracy}m).`,
      };
    }
    return {
      level,
      candidate: "boundary_uncertain",
      statusLabel: "Near Office — Verification Pending",
      verificationMethod: "refined_gps",
      confidence: "low",
      distanceMeters: distance,
      reportedAccuracyM: accuracy,
      upperBoundMeters: upperBound,
      lowerBoundMeters: lowerBound,
      canConfirmEntry: false,
      canConfirmExit: false,
      requiresSupplementalVerification: true,
      reason: `Uncertainty radius extends past entry boundary (${distance}m + ±${accuracy}m = ${upperBound}m > ${cfg.entryRadiusM}m).`,
    };
  }

  // Level 3 — Indoor adaptive verification (101–150m)
  // Example: 18m distance + 129m uncertainty = 147m <= 150m -> strong indoor inside candidate!
  // Example: 109m distance + 129m uncertainty = 238m > 150m -> boundary uncertain, do NOT auto-confirm entry!
  if (upperBound <= cfg.entryRadiusM) {
    const ready = params.sampleCount >= cfg.minConsistentSamples && params.isConsistent;
    return {
      level,
      candidate: "inside_office",
      statusLabel: ready ? "Verified — Inside Office" : "Refining Location",
      verificationMethod: "indoor_adaptive",
      confidence: ready ? "medium" : "low",
      distanceMeters: distance,
      reportedAccuracyM: accuracy,
      upperBoundMeters: upperBound,
      lowerBoundMeters: lowerBound,
      canConfirmEntry: ready,
      canConfirmExit: false,
      requiresSupplementalVerification: false,
      reason: ready
        ? `Indoor adaptive verification: full uncertainty envelope (${distance}m + ±${accuracy}m = ${upperBound}m) lies within ${cfg.entryRadiusM}m entry radius.`
        : `Indoor candidate detected (${distance}m + ±${accuracy}m = ${upperBound}m <= ${cfg.entryRadiusM}m); confirming with fresh sample.`,
    };
  }

  return {
    level,
    candidate: "boundary_uncertain",
    statusLabel: params.previouslyConfirmedInside
      ? "Near Office — Verification Pending"
      : "Indoor Verification Required",
    verificationMethod: "indoor_adaptive",
    confidence: "low",
    distanceMeters: distance,
    reportedAccuracyM: accuracy,
    upperBoundMeters: upperBound,
    lowerBoundMeters: lowerBound,
    canConfirmEntry: false,
    canConfirmExit: false,
    requiresSupplementalVerification: true,
    reason: `Indoor uncertainty overlaps geofence boundary (${distance}m + ±${accuracy}m = ${upperBound}m > ${cfg.entryRadiusM}m). Use Verify Using Mobile if needed.`,
  };
}
