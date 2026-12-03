export type LeaveDurationMode = "full_day" | "half_day" | "hourly";
export type HalfDayPeriod = "morning" | "afternoon";

export interface LeaveTypeConfig {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  color: string;
  icon: string;
  is_paid: boolean;
  tracks_balance: boolean;
  annual_entitlement_minutes: number;
  accrual_method: "annual" | "monthly" | "quarterly" | "none";
  min_employment_days: number;
  requires_document: boolean;
  document_after_days: number | null;
  advance_notice_days: number;
  max_continuous_days: number | null;
  allow_half_day: boolean;
  allow_hourly: boolean;
  carry_forward_enabled: boolean;
  max_carry_forward_minutes: number;
  expiry_months: number | null;
  allow_negative_balance: boolean;
  approval_workflow: "manager_then_hr" | "hr_only" | "manager_only" | "auto";
  renewal_frequency?: "weekly" | "monthly" | "quarterly" | "yearly" | "anniversary" | "manual";
  auto_allocate?: boolean;
  is_primary?: boolean;
  expires_unused?: boolean;
  display_order?: number;
  is_active: boolean;
  archived_at: string | null;
}

export interface LeaveBalanceLedgerItem {
  leave_type_id: string;
  name: string;
  code: string | null;
  color: string;
  icon: string;
  is_paid: boolean;
  tracks_balance: boolean;
  allow_half_day: boolean;
  allow_hourly: boolean;
  requires_document: boolean;
  is_primary?: boolean;
  renewal_frequency?: string;
  expires_unused?: boolean;
  next_renewal_date?: string | null;
  allocated_minutes: number;
  accrued_minutes: number;
  carried_forward_minutes: number;
  additional_credits_minutes: number;
  consumed_minutes: number;
  pending_reserved_minutes: number;
  expired_minutes: number;
  available_minutes: number;
  ledger_entries_count: number;
}

export interface LeaveRequestItem {
  id: string;
  profile_id: string;
  employee_name: string | null;
  designation: string | null;
  department_name: string | null;
  leave_type_id: string;
  leave_type_name: string;
  leave_type_color: string;
  is_paid: boolean;
  starts_on: string;
  ends_on: string;
  hours: number;
  requested_minutes: number;
  duration_mode: LeaveDurationMode;
  half_day_period: HalfDayPeriod | null;
  start_time: string | null;
  end_time: string | null;
  working_days_count: number | null;
  excluded_days_count: number;
  status: string;
  approval_stage: string;
  reason: string | null;
  attachment_url: string | null;
  handover_notes: string | null;
  clarification_note: string | null;
  is_hr_manual: boolean;
  is_retrospective: boolean;
  created_at: string;
  reviewed_at: string | null;
  is_own: boolean;
}

export interface HolidayItem {
  id: string;
  title: string;
  holiday_type: string;
  starts_on: string;
  ends_on: string;
  is_half_day: boolean;
  is_paid: boolean;
}

export interface LeavePolicyItem {
  id: string;
  name: string;
  description: string | null;
  applicable_employment_types: string[];
  leave_year_start_month: number;
  proration_enabled: boolean;
  effective_date: string;
  is_active: boolean;
  assigned_count: number;
}

export interface TeamBalanceRow {
  profile_id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
  designation: string | null;
  employment_type: string | null;
  department_name: string | null;
  total_available_minutes: number;
  total_used_minutes: number;
  has_policy: boolean;
}

export interface LeaveDashboardPayload {
  year: number;
  has_policy: boolean;
  active_policy: {
    id: string;
    name: string;
    description: string | null;
    proration_enabled: boolean;
    effective_from: string;
    version_number: number | null;
  } | null;
  types: LeaveTypeConfig[];
  balances: LeaveBalanceLedgerItem[];
  requests: LeaveRequestItem[];
  holidays: HolidayItem[];
  policies: LeavePolicyItem[];
  hr_stats: {
    on_leave_today?: number;
    pending_requests?: number;
    upcoming_leave?: number;
    approved_this_month?: number;
    missing_policy_count?: number;
  };
  team_balances: TeamBalanceRow[];
  dept_breakdown: { department: string; requests_count: number; hours_used: number }[];
}

export interface LeaveDurationPreview {
  calendarDays: number;
  workingDays: number;
  excludedWeekendDays: number;
  excludedHolidayDays: number;
  halfHolidayDays: number;
  requestedMinutes: number;
  requestedHours: number;
  dailyMinutes: number;
  error?: string;
}

/**
 * Formats integer minutes into a human-readable days + hours string
 * using the employee's actual daily schedule minutes (never hardcoded to 8h).
 */
export function formatLeaveDuration(minutes: number, dailyMinutes = 480): string {
  const safeDaily = Math.max(60, dailyMinutes);
  const abs = Math.abs(Math.round(minutes));
  const sign = minutes < 0 ? "-" : "";
  const hours = Math.round((abs / 60) * 100) / 100;
  const days = Math.round((abs / safeDaily) * 100) / 100;
  if (abs === 0) return "0 h (0 d)";
  return `${sign}${days} d (${sign}${hours} h)`;
}

/**
 * Pure schedule-aware leave duration calculator mirroring `prolx_calculate_leave_duration`.
 * Evaluates each date against working weekdays, weekly days off, full/half-day holidays,
 * and requested mode (full_day, half_day, hourly).
 */
export function calculateLeaveDurationPreview(params: {
  from: string;
  to: string;
  mode: LeaveDurationMode;
  startTime?: string;
  endTime?: string;
  workingDays?: number[]; // ISO 1=Mon..7=Sun
  dailyMinutes?: number;
  holidays?: HolidayItem[];
}): LeaveDurationPreview {
  const workingDays = params.workingDays?.length ? params.workingDays : [1, 2, 3, 4, 5];
  const dailyMinutes = Math.max(60, params.dailyMinutes || 480);
  const holidays = params.holidays || [];

  if (!params.from || !params.to) {
    return {
      calendarDays: 0,
      workingDays: 0,
      excludedWeekendDays: 0,
      excludedHolidayDays: 0,
      halfHolidayDays: 0,
      requestedMinutes: 0,
      requestedHours: 0,
      dailyMinutes,
    };
  }

  const start = new Date(`${params.from}T00:00:00Z`);
  const end = new Date(`${params.to}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return {
      calendarDays: 0,
      workingDays: 0,
      excludedWeekendDays: 0,
      excludedHolidayDays: 0,
      halfHolidayDays: 0,
      requestedMinutes: 0,
      requestedHours: 0,
      dailyMinutes,
      error: "End date cannot precede start date.",
    };
  }

  const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
  if (diffDays > 93) {
    return {
      calendarDays: diffDays,
      workingDays: 0,
      excludedWeekendDays: 0,
      excludedHolidayDays: 0,
      halfHolidayDays: 0,
      requestedMinutes: 0,
      requestedHours: 0,
      dailyMinutes,
      error: "Leave range cannot exceed 93 days in a single request.",
    };
  }

  if (params.mode === "half_day" && params.from !== params.to) {
    return {
      calendarDays: diffDays,
      workingDays: 0,
      excludedWeekendDays: 0,
      excludedHolidayDays: 0,
      halfHolidayDays: 0,
      requestedMinutes: 0,
      requestedHours: 0,
      dailyMinutes,
      error: "Half-day leave applies to a single date.",
    };
  }

  if (params.mode === "hourly") {
    if (params.from !== params.to) {
      return {
        calendarDays: diffDays,
        workingDays: 0,
        excludedWeekendDays: 0,
        excludedHolidayDays: 0,
        halfHolidayDays: 0,
        requestedMinutes: 0,
        requestedHours: 0,
        dailyMinutes,
        error: "Hourly leave must be within a single date.",
      };
    }
    const [sh, sm] = (params.startTime || "09:00").split(":").map(Number);
    const [eh, em] = (params.endTime || "11:00").split(":").map(Number);
    const sMins = sh * 60 + sm;
    const eMins = eh * 60 + em;
    if (Number.isNaN(sMins) || Number.isNaN(eMins) || eMins <= sMins) {
      return {
        calendarDays: 1,
        workingDays: 0,
        excludedWeekendDays: 0,
        excludedHolidayDays: 0,
        halfHolidayDays: 0,
        requestedMinutes: 0,
        requestedHours: 0,
        dailyMinutes,
        error: "End time must be after start time.",
      };
    }
    const iso = start.getUTCDay() === 0 ? 7 : start.getUTCDay();
    const isOff = !workingDays.includes(iso);
    const isHol = holidays.some((h) => !h.is_half_day && params.from >= h.starts_on && params.from <= h.ends_on);
    const mins = isOff || isHol ? 0 : Math.min(dailyMinutes, Math.max(15, eMins - sMins));
    return {
      calendarDays: 1,
      workingDays: Math.round((mins / dailyMinutes) * 100) / 100,
      excludedWeekendDays: isOff ? 1 : 0,
      excludedHolidayDays: isHol ? 1 : 0,
      halfHolidayDays: 0,
      requestedMinutes: mins,
      requestedHours: Math.round((mins / 60) * 100) / 100,
      dailyMinutes,
    };
  }

  let calDays = 0;
  let workDays = 0;
  let offDays = 0;
  let holDays = 0;
  let halfHolDays = 0;
  let totalMins = 0;

  for (let i = 0; i < diffDays; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const isoStr = d.toISOString().slice(0, 10);
    const isoDow = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
    calDays++;

    if (!workingDays.includes(isoDow)) {
      offDays++;
      continue;
    }

    const fullHol = holidays.some((h) => !h.is_half_day && isoStr >= h.starts_on && isoStr <= h.ends_on);
    if (fullHol) {
      holDays++;
      continue;
    }

    const halfHol = holidays.some((h) => h.is_half_day && isoStr >= h.starts_on && isoStr <= h.ends_on);
    if (params.mode === "half_day" || halfHol) {
      const m = Math.round(dailyMinutes / 2);
      totalMins += m;
      workDays += 0.5;
      if (halfHol) halfHolDays++;
    } else {
      totalMins += dailyMinutes;
      workDays += 1;
    }
  }

  return {
    calendarDays: calDays,
    workingDays: workDays,
    excludedWeekendDays: offDays,
    excludedHolidayDays: holDays,
    halfHolidayDays: halfHolDays,
    requestedMinutes: totalMins,
    requestedHours: Math.round((totalMins / 60) * 100) / 100,
    dailyMinutes,
  };
}

