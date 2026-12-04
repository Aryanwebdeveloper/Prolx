import type {
  AttendanceIntervalRecord,
  BreakIntervalRecord,
  WorkingHoursBreakdown,
} from "./attendance-types";

type Span = { start: number; end: number };

function mergeSpans(spans: Span[]): Span[] {
  if (spans.length === 0) return [];
  const sorted = [...spans]
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  if (sorted.length === 0) return [];
  const merged: Span[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

function sumSpanSeconds(spans: Span[]): number {
  return spans.reduce((acc, s) => acc + Math.max(0, (s.end - s.start) / 1000), 0);
}

/**
 * Computes exact intersection seconds between two lists of merged spans.
 * Used so that a break overlapping an outside_office interval is NEVER subtracted twice.
 */
function intersectSpanSeconds(a: Span[], b: Span[]): number {
  let totalMs = 0;
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const start = Math.max(a[i].start, b[j].start);
    const end = Math.min(a[i].end, b[j].end);
    if (end > start) totalMs += end - start;
    if (a[i].end < b[j].end) i++;
    else j++;
  }
  return totalMs / 1000;
}

/**
 * Authoritative non-overlapping working-hours calculation engine.
 * - Separates elapsed session, verified office presence, outside office, breaks, remote, outdoor, and unverified.
 * - Never subtracts outside-office time twice.
 * - Never subtracts a break twice when it overlaps an outside-office or unverified interval.
 */
export function calculateWorkingHours(params: {
  sessionStartIso: string | null;
  sessionEndIso: string | null;
  nowMs?: number;
  intervals: AttendanceIntervalRecord[];
  breaks: BreakIntervalRecord[];
  scheduledMinutes?: number;
  approvedOvertimeMinutes?: number;
  overtimeThresholdMinutes?: number;
}): WorkingHoursBreakdown {
  const now = params.nowMs ?? Date.now();
  const scheduledSeconds = Math.max(0, (params.scheduledMinutes ?? 480) * 60);

  if (!params.sessionStartIso) {
    return {
      totalElapsedSeconds: 0,
      verifiedOfficePresenceSeconds: 0,
      verifiedOfficeWorkingSeconds: 0,
      outsideOfficeSeconds: 0,
      authorizedBreakSeconds: 0,
      unpaidBreakSeconds: 0,
      paidBreakSeconds: 0,
      approvedRemoteSeconds: 0,
      approvedOutdoorSeconds: 0,
      unverifiedSeconds: 0,
      recognizedWorkingSeconds: 0,
      scheduledSeconds,
      remainingTargetSeconds: scheduledSeconds,
      potentialOvertimeSeconds: 0,
      approvedOvertimeSeconds: Math.max(0, (params.approvedOvertimeMinutes ?? 0) * 60),
    };
  }

  const sessionStartMs = new Date(params.sessionStartIso).getTime();
  const sessionEndMs = params.sessionEndIso ? new Date(params.sessionEndIso).getTime() : now;
  const totalElapsedSeconds = Math.max(0, Math.floor((sessionEndMs - sessionStartMs) / 1000));

  const toSpan = (startedAt: string, endedAt: string | null): Span | null => {
    const s = Math.max(sessionStartMs, new Date(startedAt).getTime());
    const e = Math.min(sessionEndMs, endedAt ? new Date(endedAt).getTime() : sessionEndMs);
    return e > s ? { start: s, end: e } : null;
  };

  const officeSpans = mergeSpans(
    params.intervals
      .filter((i) => i.interval_category === "office_presence" && i.verification_state === "verified")
      .map((i) => toSpan(i.started_at, i.ended_at))
      .filter((x): x is Span => x !== null)
  );
  const outsideSpans = mergeSpans(
    params.intervals
      .filter((i) => i.interval_category === "outside_office")
      .map((i) => toSpan(i.started_at, i.ended_at))
      .filter((x): x is Span => x !== null)
  );
  const unverifiedSpans = mergeSpans(
    params.intervals
      .filter(
        (i) =>
          i.interval_category === "unverified" ||
          (i.interval_category === "office_presence" && i.verification_state !== "verified")
      )
      .map((i) => toSpan(i.started_at, i.ended_at))
      .filter((x): x is Span => x !== null)
  );
  const remoteSpans = mergeSpans(
    params.intervals
      .filter((i) => i.interval_category === "remote_work")
      .map((i) => toSpan(i.started_at, i.ended_at))
      .filter((x): x is Span => x !== null)
  );
  const outdoorSpans = mergeSpans(
    params.intervals
      .filter((i) => i.interval_category === "outdoor_duty")
      .map((i) => toSpan(i.started_at, i.ended_at))
      .filter((x): x is Span => x !== null)
  );

  const unpaidBreakSpans = mergeSpans(
    params.breaks
      .filter((b) => !b.is_paid)
      .map((b) => toSpan(b.started_at, b.ended_at))
      .filter((x): x is Span => x !== null)
  );
  const paidBreakSpans = mergeSpans(
    params.breaks
      .filter((b) => b.is_paid)
      .map((b) => toSpan(b.started_at, b.ended_at))
      .filter((x): x is Span => x !== null)
  );

  const verifiedOfficePresenceSeconds = Math.floor(sumSpanSeconds(officeSpans));
  const outsideOfficeSeconds = Math.floor(sumSpanSeconds(outsideSpans));
  const unverifiedSeconds = Math.floor(sumSpanSeconds(unverifiedSpans));
  const approvedRemoteSeconds = Math.floor(sumSpanSeconds(remoteSpans));
  const approvedOutdoorSeconds = Math.floor(sumSpanSeconds(outdoorSpans));

  const unpaidBreakSeconds = Math.floor(sumSpanSeconds(unpaidBreakSpans));
  const paidBreakSeconds = Math.floor(sumSpanSeconds(paidBreakSpans));
  const authorizedBreakSeconds = unpaidBreakSeconds + paidBreakSeconds;

  // Only subtract unpaid break time that actually occurred inside office_presence (never double-deduct outside/unverified!)
  const unpaidBreakInsideOffice = Math.floor(intersectSpanSeconds(officeSpans, unpaidBreakSpans));
  const unpaidBreakInsideRemote = Math.floor(intersectSpanSeconds(remoteSpans, unpaidBreakSpans));
  const unpaidBreakInsideOutdoor = Math.floor(intersectSpanSeconds(outdoorSpans, unpaidBreakSpans));

  const verifiedOfficeWorkingSeconds = Math.max(
    0,
    verifiedOfficePresenceSeconds - unpaidBreakInsideOffice
  );

  const recognizedWorkingSeconds = Math.max(
    0,
    verifiedOfficeWorkingSeconds +
      Math.max(0, approvedRemoteSeconds - unpaidBreakInsideRemote) +
      Math.max(0, approvedOutdoorSeconds - unpaidBreakInsideOutdoor)
  );

  const remainingTargetSeconds = Math.max(0, scheduledSeconds - recognizedWorkingSeconds);
  const thresholdSec = Math.max(0, (params.overtimeThresholdMinutes ?? 30) * 60);
  const rawOvertime = recognizedWorkingSeconds - scheduledSeconds;
  const potentialOvertimeSeconds = rawOvertime >= thresholdSec ? rawOvertime : 0;

  return {
    totalElapsedSeconds,
    verifiedOfficePresenceSeconds,
    verifiedOfficeWorkingSeconds,
    outsideOfficeSeconds,
    authorizedBreakSeconds,
    unpaidBreakSeconds,
    paidBreakSeconds,
    approvedRemoteSeconds,
    approvedOutdoorSeconds,
    unverifiedSeconds,
    recognizedWorkingSeconds,
    scheduledSeconds,
    remainingTargetSeconds,
    potentialOvertimeSeconds,
    approvedOvertimeSeconds: Math.max(0, (params.approvedOvertimeMinutes ?? 0) * 60),
  };
}

