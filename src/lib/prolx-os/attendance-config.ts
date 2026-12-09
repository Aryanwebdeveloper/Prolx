/**
 * Centralized Attendance 3.2 Timing & Fast Geofence Configuration.
 * Local GPS monitoring runs independently on the employee device from the 5-minute server heartbeat.
 */
export const INITIAL_LOCATION_TARGET_MIN_MS = 5_000;
export const INITIAL_LOCATION_TARGET_MAX_MS = 15_000;
export const INITIAL_GPS_TIMEOUT_MS = 10_000; // Fast initial acquisition target (5-15s)
export const FOLLOWUP_CONFIRMATION_SAMPLE_MS = 3_500; // Stationary device 2nd fresh sample trigger

export const HEARTBEAT_INTERVAL_MS = 300_000; // 300s (5 minutes)
export const HEARTBEAT_JITTER_MAX_MS = 25_000; // 0-25s randomized jitter
export const HEARTBEAT_STALE_WARNING_MS = 420_000; // 7 minutes
export const EXTENDED_UNVERIFIED_MS = 600_000; // 10 minutes
export const GPS_OBSERVATION_FRESHNESS_MS = 180_000; // 3 minutes

export const ENTRY_CONFIRMATION_SECONDS = 10; // Fast 10s entry confirmation (with >=2 fresh observations)
export const EXIT_CONFIRMATION_SECONDS = 60; // 60s exit confirmation (with >=2 fresh observations)
export const DEFAULT_ENTRY_RADIUS_M = 150;
export const DEFAULT_EXIT_RADIUS_M = 200;
export const DEFAULT_MAX_GPS_ACCURACY_M = 50;

export const OFFICE_CONFIG_BROADCAST_CHANNEL = "prolx_office_config_sync";

export function computeJitteredHeartbeatDelay(baseMs: number = HEARTBEAT_INTERVAL_MS): number {
  const jitter = Math.floor(Math.random() * HEARTBEAT_JITTER_MAX_MS);
  return Math.max(60_000, baseMs) + jitter;
}
