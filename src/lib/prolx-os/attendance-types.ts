export type LocationVerificationState =
  | "Waiting for Location"
  | "Permission Required"
  | "Verifying Location"
  | "Inside Office"
  | "Boundary / Rechecking"
  | "Exit Pending"
  | "Outside Office"
  | "Outside Office — Verification Pending"
  | "Entry Pending"
  | "Location Unverified"
  | "GPS Unavailable"
  | "Approved Remote Work"
  | "Approved Outdoor Duty";

export type IntervalCategory =
  | "office_presence"
  | "outside_office"
  | "unverified"
  | "remote_work"
  | "outdoor_duty";

export type AttendancePolicy30 = {
  organization_id: string;
  attendance_enabled: boolean;
  commencement_date: string;
  reset_generation: number;
  auto_absence_enabled: boolean;
  absence_grace_minutes: number;
  late_grace_minutes: number;
  half_day_minutes: number;
  auto_location_verification: boolean;
  auto_checkin_enabled: boolean;
  auto_checkout_enabled: boolean;
  auto_exit_detection: boolean;
  auto_reentry_detection: boolean;
  auto_pause_on_exit: boolean;
  gps_verification_required: boolean;
  entry_radius_m: number;
  exit_radius_m: number;
  gps_accuracy_m: number;
  entry_confirmation_seconds: number;
  exit_confirmation_seconds: number;
  heartbeat_interval_seconds: number;
  gps_freshness_seconds?: number;
  stale_evidence_seconds: number;
  unverified_warning_seconds: number;
  monitoring_start_time: string;
  monitoring_end_time: string;
  overtime_threshold_minutes: number;
  overtime_approval_required: boolean;
  evidence_retention_days: number;
  effective_transition_policy: "first_reliable_outside" | "confirmation_time" | "midpoint";
  policy_version: number;
  offline_enabled: boolean;
  manual_hr_enabled: boolean;
  correction_window_days: number;
  locked_before_date: string | null;
};

export type AuthorizedWorkLocation = {
  id: string;
  name: string;
  address?: string | null;
  location_type: "office" | "home" | "secondary" | "temporary_remote" | "client_site" | "field_work";
  latitude: number | null;
  longitude: number | null;
  entry_radius_m: number;
  exit_radius_m: number;
  gps_accuracy_m?: number;
  is_assigned?: boolean;
  active: boolean;
};

export type GpsObservation = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  timestampMs: number;
};

export type GeofenceEvaluation = {
  classification:
    | "strong_inside"
    | "strong_outside"
    | "distant_outside_low_accuracy"
    | "boundary_uncertain"
    | "low_accuracy"
    | "no_locations";
  location: AuthorizedWorkLocation | null;
  distanceMeters: number | null;
  accuracyMeters: number;
  effectiveEntryRadius: number;
  effectiveExitRadius: number;
};

export type AttendanceIntervalRecord = {
  id: string;
  interval_category: IntervalCategory;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  verification_state: string;
  work_location_name: string | null;
  source: string;
  evidence_confidence: string;
  correction_status?: string;
};

export type BreakIntervalRecord = {
  id: string;
  break_type: string;
  started_at: string;
  ended_at: string | null;
  is_paid: boolean;
};

export type WorkingHoursBreakdown = {
  totalElapsedSeconds: number;
  verifiedOfficePresenceSeconds: number;
  verifiedOfficeWorkingSeconds: number;
  outsideOfficeSeconds: number;
  authorizedBreakSeconds: number;
  unpaidBreakSeconds: number;
  paidBreakSeconds: number;
  approvedRemoteSeconds: number;
  approvedOutdoorSeconds: number;
  unverifiedSeconds: number;
  recognizedWorkingSeconds: number;
  scheduledSeconds: number;
  remainingTargetSeconds: number;
  potentialOvertimeSeconds: number;
  approvedOvertimeSeconds: number;
};

