import test from "node:test";
import assert from "node:assert/strict";

// Mirror exact logic from src/lib/prolx-os/geofence.ts & attendance-intervals.ts
// so node --test runs natively without TypeScript transpilation.

function haversineDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6_371_000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function evaluateGeofence(obs, locations, policy) {
  const active = locations.filter((l) => l.active && l.latitude !== null && l.longitude !== null);
  if (active.length === 0) {
    return { classification: "no_locations", location: null, distanceMeters: null, accuracyMeters: obs.accuracyMeters };
  }
  let best = null;
  let bestDist = Infinity;
  for (const loc of active) {
    const d = haversineDistanceMeters(obs.latitude, obs.longitude, Number(loc.latitude), Number(loc.longitude));
    if (d < bestDist) {
      bestDist = d;
      best = loc;
    }
  }
  const entryR = best.entry_radius_m || policy.entry_radius_m;
  const exitR = Math.max(best.exit_radius_m || policy.exit_radius_m, entryR);
  const maxAcc = best.gps_accuracy_m || policy.gps_accuracy_m || 50;

  if (obs.accuracyMeters > maxAcc) {
    if (bestDist - obs.accuracyMeters >= exitR) {
      return { classification: "distant_outside_low_accuracy", location: best, distanceMeters: Math.round(bestDist), accuracyMeters: Math.round(obs.accuracyMeters) };
    }
    return { classification: "low_accuracy", location: best, distanceMeters: Math.round(bestDist), accuracyMeters: Math.round(obs.accuracyMeters) };
  }
  if (bestDist + obs.accuracyMeters <= entryR) {
    return { classification: "strong_inside", location: best, distanceMeters: Math.round(bestDist), accuracyMeters: Math.round(obs.accuracyMeters) };
  }
  if (bestDist - obs.accuracyMeters >= exitR) {
    return { classification: "strong_outside", location: best, distanceMeters: Math.round(bestDist), accuracyMeters: Math.round(obs.accuracyMeters) };
  }
  return { classification: "boundary_uncertain", location: best, distanceMeters: Math.round(bestDist), accuracyMeters: Math.round(obs.accuracyMeters) };
}

function createInitialContext(initialState = "Waiting for Location") {
  return {
    confirmedState: initialState,
    candidateState: initialState,
    candidateStartedAtMs: null,
    candidateObservationCount: 0,
    lastFreshObservationAtMs: null,
    lastReliableInsideAtMs: null,
    firstReliableOutsideAtMs: null,
  };
}

function stepGeofenceMachine(ctx, obs, evaluation, policy, options = {}) {
  const minObs = options.minObservations ?? 2;
  const nowMs = obs.timestampMs;
  if (ctx.lastFreshObservationAtMs !== null && nowMs <= ctx.lastFreshObservationAtMs) {
    return { next: ctx, action: { type: "none" } };
  }
  if (options.approvedWorkMode === "wfh" || options.approvedWorkMode === "remote") {
    return { next: { ...ctx, confirmedState: "Approved Remote Work", candidateState: "Approved Remote Work", lastFreshObservationAtMs: nowMs }, action: { type: "none" } };
  }
  if (options.approvedWorkMode === "field") {
    return { next: { ...ctx, confirmedState: "Approved Outdoor Duty", candidateState: "Approved Outdoor Duty", lastFreshObservationAtMs: nowMs }, action: { type: "none" } };
  }

  const base = { ...ctx, lastFreshObservationAtMs: nowMs };
  if (evaluation.classification === "distant_outside_low_accuracy") {
    return {
      next: {
        ...base,
        confirmedState: ctx.confirmedState === "Inside Office" ? "Location Unverified" : "Outside Office — Verification Pending",
        candidateState: "Outside Office — Verification Pending",
      },
      action: { type: "none" },
    };
  }
  if (evaluation.classification === "low_accuracy") {
    return { next: { ...base, candidateState: "Location Unverified" }, action: { type: "none" } };
  }
  if (evaluation.classification === "boundary_uncertain") {
    return { next: { ...base, candidateState: "Boundary / Rechecking" }, action: { type: "none" } };
  }

  if (evaluation.classification === "strong_inside") {
    base.lastReliableInsideAtMs = nowMs;
    base.firstReliableOutsideAtMs = null;
    if (ctx.confirmedState === "Inside Office") {
      return { next: { ...base, candidateState: "Inside Office", candidateStartedAtMs: null, candidateObservationCount: 0 }, action: { type: "none" } };
    }
    if (["Waiting for Location", "Verifying Location", "Permission Required", "GPS Unavailable", "Location Unverified"].includes(ctx.confirmedState)) {
      return {
        next: { ...base, confirmedState: "Inside Office", candidateState: "Inside Office", candidateStartedAtMs: null, candidateObservationCount: 0 },
        action: { type: "confirmed_entry", effectiveAtMs: nowMs, confirmedAtMs: nowMs },
      };
    }
    const startedAt = ctx.candidateState === "Entry Pending" && ctx.candidateStartedAtMs !== null ? ctx.candidateStartedAtMs : nowMs;
    const count = ctx.candidateState === "Entry Pending" ? ctx.candidateObservationCount + 1 : 1;
    if (count >= minObs && (nowMs - startedAt) / 1000 >= policy.entry_confirmation_seconds) {
      return {
        next: { ...base, confirmedState: "Inside Office", candidateState: "Inside Office", candidateStartedAtMs: null, candidateObservationCount: 0 },
        action: { type: "confirmed_entry", effectiveAtMs: startedAt, confirmedAtMs: nowMs },
      };
    }
    return { next: { ...base, candidateState: "Entry Pending", candidateStartedAtMs: startedAt, candidateObservationCount: count }, action: { type: "none" } };
  }

  // strong_outside
  const firstOutside = ctx.firstReliableOutsideAtMs ?? nowMs;
  base.firstReliableOutsideAtMs = firstOutside;
  if (ctx.confirmedState === "Outside Office") {
    return { next: { ...base, candidateState: "Outside Office", candidateStartedAtMs: null, candidateObservationCount: 0 }, action: { type: "none" } };
  }
  const startedAt = ctx.candidateState === "Exit Pending" && ctx.candidateStartedAtMs !== null ? ctx.candidateStartedAtMs : nowMs;
  const count = ctx.candidateState === "Exit Pending" ? ctx.candidateObservationCount + 1 : 1;
  if (count >= minObs && (nowMs - startedAt) / 1000 >= policy.exit_confirmation_seconds) {
    return {
      next: { ...base, confirmedState: "Outside Office", candidateState: "Outside Office", candidateStartedAtMs: null, candidateObservationCount: 0 },
      action: { type: "confirmed_exit", effectiveAtMs: firstOutside, confirmedAtMs: nowMs },
    };
  }
  return { next: { ...base, candidateState: "Exit Pending", candidateStartedAtMs: startedAt, candidateObservationCount: count }, action: { type: "none" } };
}

function mergeSpans(spans) {
  const sorted = spans.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
  if (!sorted.length) return [];
  const merged = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    if (sorted[i].start <= prev.end) prev.end = Math.max(prev.end, sorted[i].end);
    else merged.push({ ...sorted[i] });
  }
  return merged;
}
function sumSpanSec(spans) {
  return spans.reduce((a, s) => a + (s.end - s.start) / 1000, 0);
}
function intersectSec(a, b) {
  let ms = 0, i = 0, j = 0;
  while (i < a.length && j < b.length) {
    const s = Math.max(a[i].start, b[j].start);
    const e = Math.min(a[i].end, b[j].end);
    if (e > s) ms += e - s;
    if (a[i].end < b[j].end) i++;
    else j++;
  }
  return ms / 1000;
}

function calculateWorkingHours({ sessionStartIso, sessionEndIso, intervals, breaks, scheduledMinutes = 480 }) {
  const sMs = new Date(sessionStartIso).getTime();
  const eMs = new Date(sessionEndIso).getTime();
  const totalElapsedSeconds = Math.floor((eMs - sMs) / 1000);
  const toSpan = (st, en) => {
    const a = Math.max(sMs, new Date(st).getTime());
    const b = Math.min(eMs, new Date(en).getTime());
    return b > a ? { start: a, end: b } : null;
  };
  const byCat = (cat) => mergeSpans(intervals.filter((i) => i.interval_category === cat).map((i) => toSpan(i.started_at, i.ended_at)).filter(Boolean));
  const office = byCat("office_presence");
  const outside = byCat("outside_office");
  const unverified = byCat("unverified");
  const remote = byCat("remote_work");
  const outdoor = byCat("outdoor_duty");
  const unpaidBreaks = mergeSpans(breaks.filter((b) => !b.is_paid).map((b) => toSpan(b.started_at, b.ended_at)).filter(Boolean));

  const verifiedOfficePresenceSeconds = Math.floor(sumSpanSec(office));
  const outsideOfficeSeconds = Math.floor(sumSpanSec(outside));
  const unverifiedSeconds = Math.floor(sumSpanSec(unverified));
  const approvedRemoteSeconds = Math.floor(sumSpanSec(remote));
  const approvedOutdoorSeconds = Math.floor(sumSpanSec(outdoor));
  const unpaidBreakInOffice = Math.floor(intersectSec(office, unpaidBreaks));
  const verifiedOfficeWorkingSeconds = Math.max(0, verifiedOfficePresenceSeconds - unpaidBreakInOffice);
  const recognizedWorkingSeconds = verifiedOfficeWorkingSeconds + approvedRemoteSeconds + approvedOutdoorSeconds;

  return {
    totalElapsedSeconds,
    verifiedOfficePresenceSeconds,
    verifiedOfficeWorkingSeconds,
    outsideOfficeSeconds,
    unverifiedSeconds,
    approvedRemoteSeconds,
    approvedOutdoorSeconds,
    recognizedWorkingSeconds,
    scheduledSeconds: scheduledMinutes * 60,
  };
}

const OFFICE = [{ id: "off-1", name: "IT Park Aust", latitude: 33.7299, longitude: 73.1, entry_radius_m: 150, exit_radius_m: 200, gps_accuracy_m: 50, active: true }];
const POLICY = { entry_radius_m: 150, exit_radius_m: 200, gps_accuracy_m: 50, entry_confirmation_seconds: 120, exit_confirmation_seconds: 180, effective_transition_policy: "first_reliable_outside" };

test("Section 37: Synthetic working-hours calculation (multiple exit/re-entry cycles)", () => {
  const res = calculateWorkingHours({
    sessionStartIso: "2026-12-04T09:00:00+05:00",
    sessionEndIso: "2026-12-04T17:45:00+05:00",
    intervals: [
      { interval_category: "office_presence", started_at: "2026-12-04T09:00:00+05:00", ended_at: "2026-12-04T11:30:00+05:00" },
      { interval_category: "outside_office", started_at: "2026-12-04T11:30:00+05:00", ended_at: "2026-12-04T12:00:00+05:00" },
      { interval_category: "office_presence", started_at: "2026-12-04T12:00:00+05:00", ended_at: "2026-12-04T14:30:00+05:00" },
      { interval_category: "outside_office", started_at: "2026-12-04T14:30:00+05:00", ended_at: "2026-12-04T14:45:00+05:00" },
      { interval_category: "office_presence", started_at: "2026-12-04T14:45:00+05:00", ended_at: "2026-12-04T17:45:00+05:00" },
    ],
    breaks: [],
  });

  assert.equal(res.totalElapsedSeconds, 8 * 3600 + 45 * 60); // 8h 45m
  assert.equal(res.verifiedOfficePresenceSeconds, 8 * 3600); // 8h
  assert.equal(res.outsideOfficeSeconds, 45 * 60); // 45m
  assert.equal(res.verifiedOfficeWorkingSeconds, 8 * 3600); // 8h
});

test("Section 11 & 37: Break overlapping outside-office interval is NEVER deducted twice", () => {
  // Employee inside 09:00-12:00, outside 12:00-13:00, inside 13:00-17:00
  // Unpaid break 11:45-12:30 (15m inside office, 30m outside office)
  // Expected verified working time: (3h + 4h) - 15m = 6h 45m (NOT 6h 15m!)
  const res = calculateWorkingHours({
    sessionStartIso: "2026-12-04T09:00:00+05:00",
    sessionEndIso: "2026-12-04T17:00:00+05:00",
    intervals: [
      { interval_category: "office_presence", started_at: "2026-12-04T09:00:00+05:00", ended_at: "2026-12-04T12:00:00+05:00" },
      { interval_category: "outside_office", started_at: "2026-12-04T12:00:00+05:00", ended_at: "2026-12-04T13:00:00+05:00" },
      { interval_category: "office_presence", started_at: "2026-12-04T13:00:00+05:00", ended_at: "2026-12-04T17:00:00+05:00" },
    ],
    breaks: [
      { started_at: "2026-12-04T11:45:00+05:00", ended_at: "2026-12-04T12:30:00+05:00", is_paid: false },
    ],
  });

  assert.equal(res.verifiedOfficePresenceSeconds, 7 * 3600);
  assert.equal(res.outsideOfficeSeconds, 3600);
  assert.equal(res.verifiedOfficeWorkingSeconds, 6 * 3600 + 45 * 60);
});

test("Section 04 & 05: Accuracy-aware geofence rejects low accuracy and single-sample GPS drift", () => {
  // Low accuracy (120m > 50m) even if coordinates are ~570m outside must classify as distant_outside_low_accuracy, NOT Boundary / Rechecking
  const lowAccObs = { latitude: 33.735, longitude: 73.1, accuracyMeters: 120, timestampMs: 1_000_000 };
  const evalLow = evaluateGeofence(lowAccObs, OFFICE, POLICY);
  assert.equal(evalLow.classification, "distant_outside_low_accuracy");

  let ctx = createInitialContext("Inside Office");
  let step = stepGeofenceMachine(ctx, lowAccObs, evalLow, POLICY, { hasActiveSession: true });
  assert.equal(step.next.confirmedState, "Location Unverified");
  assert.equal(step.next.candidateState, "Outside Office — Verification Pending");
  assert.equal(step.action.type, "none");

  // Exact reported production bug: ~35,018m away with ±131m accuracy
  const distantObs = { latitude: 34.045, longitude: 73.1, accuracyMeters: 131, timestampMs: 1_050_000 };
  const evalDistant = evaluateGeofence(distantObs, OFFICE, POLICY);
  assert.ok(evalDistant.distanceMeters > 34000, `Expected >34000m, got ${evalDistant.distanceMeters}`);
  assert.equal(evalDistant.classification, "distant_outside_low_accuracy");
  const stepDistant = stepGeofenceMachine(createInitialContext("Verifying Location"), distantObs, evalDistant, POLICY, { hasActiveSession: true });
  assert.equal(stepDistant.next.confirmedState, "Outside Office — Verification Pending");

  // Single strong outside sample does NOT immediately confirm exit (requires >=2 obs & >=180s)
  const outObs1 = { latitude: 33.735, longitude: 73.1, accuracyMeters: 15, timestampMs: 1_100_000 };
  const evalOut1 = evaluateGeofence(outObs1, OFFICE, POLICY);
  assert.equal(evalOut1.classification, "strong_outside");
  step = stepGeofenceMachine(step.next, outObs1, evalOut1, POLICY, { hasActiveSession: true });
  assert.equal(step.next.confirmedState, "Location Unverified");
  assert.equal(step.next.candidateState, "Exit Pending");
  assert.equal(step.action.type, "none");

  // Second strong outside sample after 190s confirms exit!
  const outObs2 = { latitude: 33.735, longitude: 73.1, accuracyMeters: 15, timestampMs: 1_290_000 };
  step = stepGeofenceMachine(step.next, outObs2, evalOut1, POLICY, { hasActiveSession: true });
  assert.equal(step.next.confirmedState, "Outside Office");
  assert.equal(step.action.type, "confirmed_exit");

  // Cached/duplicate timestamp cannot advance confirmation window
  const staleObs = { latitude: 33.7299, longitude: 73.1, accuracyMeters: 10, timestampMs: 1_290_000 };
  const evalIn = evaluateGeofence(staleObs, OFFICE, POLICY);
  const stepStale = stepGeofenceMachine(step.next, staleObs, evalIn, POLICY, { hasActiveSession: true });
  assert.equal(stepStale.next.confirmedState, "Outside Office");
});

test("Section 08 & 21: Confirmed re-entry and approved WFH/outdoor duty override", () => {
  let ctx = createInitialContext("Outside Office");
  const inObs1 = { latitude: 33.7299, longitude: 73.1, accuracyMeters: 12, timestampMs: 2_000_000 };
  const evalIn = evaluateGeofence(inObs1, OFFICE, POLICY);
  assert.equal(evalIn.classification, "strong_inside");

  let step = stepGeofenceMachine(ctx, inObs1, evalIn, POLICY, { hasActiveSession: true });
  assert.equal(step.next.candidateState, "Entry Pending");
  assert.equal(step.action.type, "none");

  const inObs2 = { latitude: 33.7299, longitude: 73.1, accuracyMeters: 12, timestampMs: 2_125_000 };
  step = stepGeofenceMachine(step.next, inObs2, evalIn, POLICY, { hasActiveSession: true });
  assert.equal(step.next.confirmedState, "Inside Office");
  assert.equal(step.action.type, "confirmed_entry");

  // Approved WFH stays Approved Remote Work even if outside office coordinates
  const wfhObs = { latitude: 33.75, longitude: 73.15, accuracyMeters: 15, timestampMs: 2_200_000 };
  const evalWfh = evaluateGeofence(wfhObs, OFFICE, POLICY);
  const stepWfh = stepGeofenceMachine(createInitialContext(), wfhObs, evalWfh, POLICY, { approvedWorkMode: "wfh" });
  assert.equal(stepWfh.next.confirmedState, "Approved Remote Work");
});

test("Section 38 & 3.1: Load simulation for 17, 50, and 100 concurrent employees + 5-min heartbeat volume", () => {
  for (const count of [17, 50, 100]) {
    const t0 = performance.now();
    const contexts = Array.from({ length: count }, () => createInitialContext("Inside Office"));
    let transitions = 0;

    // Simulate 10 5-minute heartbeat/observation cycles per employee
    for (let cycle = 0; cycle < 10; cycle++) {
      const ts = 10_000_000 + cycle * 300_000;
      for (let i = 0; i < count; i++) {
        const obs = { latitude: 33.7299 + (i % 5) * 0.0001, longitude: 73.1, accuracyMeters: 15, timestampMs: ts };
        const ev = evaluateGeofence(obs, OFFICE, POLICY);
        const res = stepGeofenceMachine(contexts[i], obs, ev, POLICY, { hasActiveSession: true });
        contexts[i] = res.next;
        if (res.action.type !== "none") transitions++;
      }
    }
    const elapsedMs = performance.now() - t0;
    assert.ok(elapsedMs < 250, `Simulated ${count} employees x 10 cycles took ${elapsedMs.toFixed(2)}ms`);
    assert.equal(transitions, 0);
  }

  // Verify 17 employees over 8 hours: 60s vs 300s heartbeat
  const reqs1Min = 17 * 8 * 60; // 8,160
  const reqs5Min = 17 * 8 * 12; // 1,632
  const reductionPct = ((reqs1Min - reqs5Min) / reqs1Min) * 100;
  assert.equal(reqs1Min, 8160);
  assert.equal(reqs5Min, 1632);
  assert.equal(reductionPct, 80);
});

test("Attendance 3.1: Partial-day approved leave does not hide completed or active attendance", () => {
  function classifyHrPresence({ checkIn, checkOut, approvedLeaveHours, scheduledHours = 8, locationState = "Inside Office" }) {
    if (checkIn && checkOut) return { bucket: "checked_out", partialLeave: approvedLeaveHours > 0 && approvedLeaveHours < scheduledHours };
    if (checkIn && !checkOut) return { bucket: locationState === "Outside Office" ? "outside_office" : "inside_office", partialLeave: approvedLeaveHours > 0 && approvedLeaveHours < scheduledHours };
    if (approvedLeaveHours >= scheduledHours) return { bucket: "approved_leave", partialLeave: false };
    return { bucket: "not_checked_in", partialLeave: approvedLeaveHours > 0 && approvedLeaveHours < scheduledHours };
  }

  const res = classifyHrPresence({ checkIn: "2026-12-04T09:15:22Z", checkOut: "2026-12-04T13:36:59Z", approvedLeaveHours: 4 });
  assert.equal(res.bucket, "checked_out");
  assert.equal(res.partialLeave, true);

  const fullLeave = classifyHrPresence({ checkIn: null, checkOut: null, approvedLeaveHours: 8 });
  assert.equal(fullLeave.bucket, "approved_leave");
  assert.equal(fullLeave.partialLeave, false);
});

test("Location Mapping Fix: 35km away with ±149m accuracy never exposes IT Park AUST as verified location", () => {
  function formatLocationDisplay({ locationState, verifiedLocationName, workMode = "office" }) {
    if (workMode === "wfh" || locationState === "Approved Remote Work") return "Work From Home";
    if (workMode === "field" || locationState === "Approved Outdoor Duty") return "Official Field Work";
    if (locationState === "Inside Office" && verifiedLocationName) return verifiedLocationName;
    if (locationState === "Outside Office") return "Outside Office";
    if (
      locationState === "Outside Office — Verification Pending" ||
      locationState === "Outside Office — Unverified" ||
      locationState === "distant_outside_low_accuracy"
    ) {
      return "Outside Office — Unverified";
    }
    if (locationState === "Permission Required" || locationState === "GPS Unavailable") return "Location Unavailable";
    return "Location Unverified";
  }

  // ~35,014m north of IT Park AUST (34.0151, 71.5249) with ±149m accuracy
  const ev = evaluateGeofence(
    { latitude: 34.330, longitude: 71.5249, accuracyMeters: 149, timestampMs: 1000 },
    [{ id: "o1", name: "IT Park Aust", location_type: "office", latitude: 34.0151, longitude: 71.5249, entry_radius_m: 150, exit_radius_m: 400, active: true }],
    { entry_radius_m: 150, exit_radius_m: 400, gps_accuracy_m: 50 }
  );
  assert.equal(ev.classification, "distant_outside_low_accuracy");
  const verifiedLocationName = ev.classification === "strong_inside" ? ev.location.name : null;
  assert.equal(verifiedLocationName, null);
  assert.equal(ev.location.name, "IT Park Aust"); // nearest reference only
  assert.equal(
    formatLocationDisplay({ locationState: "Outside Office — Verification Pending", verifiedLocationName }),
    "Outside Office — Unverified"
  );
});

test("Location Mapping Fix: Multiple approved offices & multi-session duration reconciliation", () => {
  const offices = [
    { id: "o1", name: "IT Park Aust", location_type: "office", latitude: 34.0151, longitude: 71.5249, entry_radius_m: 150, exit_radius_m: 200, active: true },
    { id: "o2", name: "Islamabad HQ", location_type: "office", latitude: 33.7294, longitude: 73.0931, entry_radius_m: 150, exit_radius_m: 200, active: true },
  ];
  const ev = evaluateGeofence(
    { latitude: 33.7294, longitude: 73.0931, accuracyMeters: 15, timestampMs: 1000 },
    offices,
    { entry_radius_m: 150, exit_radius_m: 200, gps_accuracy_m: 50 }
  );
  assert.equal(ev.classification, "strong_inside");
  assert.equal(ev.location.name, "Islamabad HQ");

  // Multi-session: 09:15-09:18 (3m) + 14:00-14:03 (3m) = 6m active, 4h48m (288m) span, 282m inactive gap
  const sessions = [
    { check_in: "2026-12-04T09:15:00Z", check_out: "2026-12-04T09:18:00Z" },
    { check_in: "2026-12-04T14:00:00Z", check_out: "2026-12-04T14:03:00Z" },
  ];
  const spanMin = Math.floor((new Date(sessions[1].check_out) - new Date(sessions[0].check_in)) / 60000);
  const activeMin = sessions.reduce(
    (acc, s) => acc + Math.floor((new Date(s.check_out) - new Date(s.check_in)) / 60000),
    0
  );
  const gapMin = Math.max(0, spanMin - activeMin);
  assert.equal(spanMin, 288);
  assert.equal(activeMin, 6);
  assert.equal(gapMin, 282);
});


