/**
 * Centralized Attendance 3.1 Timing & Geofence Configuration.
 * Local GPS monitoring runs independently from the 5-minute server heartbeat.
 */
export const HEARTBEAT_INTERVAL_MS = 300_000; // 5 minutes
export const HEARTBEAT_JITTER_MAX_MS = 25_000; // 0-25s randomized jitter
export const HEARTBEAT_STALE_WARNING_MS = 420_000; // 7 minutes
export const EXTENDED_UNVERIFIED_MS = 600_000; // 10 minutes
export const GPS_OBSERVATION_FRESHNESS_MS = 180_000; // 3 minutes
export const ENTRY_CONFIRMATION_SECONDS = 120; // 2 minutes
export const EXIT_CONFIRMATION_SECONDS = 180; // 3 minutes
export const DEFAULT_ENTRY_RADIUS_M = 150;
export const DEFAULT_EXIT_RADIUS_M = 200;
export const DEFAULT_MAX_GPS_ACCURACY_M = 50;

export function computeJitteredHeartbeatDelay(baseMs: number = HEARTBEAT_INTERVAL_MS): number {
  const jitter = Math.floor(Math.random() * HEARTBEAT_JITTER_MAX_MS);
  return Math.max(60_000, baseMs) + jitter;
}

