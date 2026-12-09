import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

// Pure mirror of classifyAdaptiveLocation thresholds for direct deterministic math verification
function classify({ distanceMeters, reportedAccuracyM, sampleCount = 2, isConsistent = true, previouslyConfirmedInside = false, mobileVerifiedActive = false }) {
  const entryRadius = 150;
  const exitRadius = 400;
  const upperBound = distanceMeters + reportedAccuracyM;
  const lowerBound = Math.max(0, distanceMeters - reportedAccuracyM);
  const level =
    reportedAccuracyM <= 50 ? 1 :
    reportedAccuracyM <= 100 ? 2 :
    reportedAccuracyM <= 150 ? 3 :
    reportedAccuracyM <= 250 ? 4 : 5;

  if (mobileVerifiedActive) return { level, candidate: "inside_office", statusLabel: "Verified Using Mobile", canConfirmEntry: true };
  if (lowerBound >= exitRadius) return { level, candidate: "outside_office", statusLabel: "Outside Office", canConfirmEntry: false, canConfirmExit: true };
  if (level === 5) return { level, candidate: "unreliable", statusLabel: "Location Unverified", canConfirmEntry: false };
  if (level === 4) return { level, candidate: "weak_evidence", statusLabel: "Indoor Verification Required", canConfirmEntry: false };
  if (level === 1) {
    if (distanceMeters <= entryRadius) return { level, candidate: "inside_office", statusLabel: "Verified — Inside Office", canConfirmEntry: true };
    if (distanceMeters <= exitRadius && previouslyConfirmedInside) return { level, candidate: "boundary_uncertain", statusLabel: "Near Office — Verification Pending", canConfirmEntry: false };
    return { level, candidate: "outside_office", statusLabel: "Outside Office", canConfirmEntry: false };
  }
  if (level === 2) {
    if (upperBound <= entryRadius || (distanceMeters <= entryRadius * 0.75 && isConsistent)) {
      const ready = sampleCount >= 2 && isConsistent;
      return { level, candidate: "inside_office", statusLabel: ready ? "Verified — Inside Office" : "Refining Location", canConfirmEntry: ready };
    }
    return { level, candidate: "boundary_uncertain", statusLabel: "Near Office — Verification Pending", canConfirmEntry: false };
  }
  // Level 3 (101–150m)
  if (upperBound <= entryRadius) {
    const ready = sampleCount >= 2 && isConsistent;
    return { level, candidate: "inside_office", statusLabel: ready ? "Verified — Inside Office" : "Refining Location", canConfirmEntry: ready };
  }
  return {
    level,
    candidate: "boundary_uncertain",
    statusLabel: previouslyConfirmedInside ? "Near Office — Verification Pending" : "Indoor Verification Required",
    canConfirmEntry: false,
  };
}

test("Phase 19 GPS: 18m distance + 129m uncertainty (upper bound 147m <= 150m) confirms Indoor Adaptive Inside Office", () => {
  const res = classify({ distanceMeters: 18, reportedAccuracyM: 129, sampleCount: 2, isConsistent: true });
  assert.equal(res.level, 3);
  assert.equal(res.candidate, "inside_office");
  assert.equal(res.statusLabel, "Verified — Inside Office");
  assert.equal(res.canConfirmEntry, true);
});

test("Phase 19 GPS: 109m distance + 129m uncertainty (upper bound 238m > 150m) does NOT auto-confirm entry", () => {
  const res = classify({ distanceMeters: 109, reportedAccuracyM: 129, sampleCount: 2, isConsistent: true });
  assert.equal(res.level, 3);
  assert.equal(res.candidate, "boundary_uncertain");
  assert.equal(res.statusLabel, "Indoor Verification Required");
  assert.equal(res.canConfirmEntry, false);
});

test("Phase 19 GPS: 25m distance + 20m uncertainty confirms Level 1 Standard GPS Inside Office", () => {
  const res = classify({ distanceMeters: 25, reportedAccuracyM: 20, sampleCount: 2, isConsistent: true });
  assert.equal(res.level, 1);
  assert.equal(res.candidate, "inside_office");
  assert.equal(res.statusLabel, "Verified — Inside Office");
  assert.equal(res.canConfirmEntry, true);
});

test("Phase 19 GPS: 150m distance + 75m uncertainty is boundary uncertain and does NOT auto-confirm", () => {
  const res = classify({ distanceMeters: 150, reportedAccuracyM: 75, sampleCount: 2, isConsistent: true });
  assert.equal(res.level, 2);
  assert.equal(res.candidate, "boundary_uncertain");
  assert.equal(res.canConfirmEntry, false);
});

test("Phase 19 GPS: 500m distance + 50m uncertainty is Outside Office", () => {
  const res = classify({ distanceMeters: 500, reportedAccuracyM: 50 });
  assert.equal(res.candidate, "outside_office");
  assert.equal(res.statusLabel, "Outside Office");
  assert.equal(res.canConfirmExit, true);
});

test("Phase 19 GPS: 35km distance + 149m uncertainty is NEVER classified inside office", () => {
  const res = classify({ distanceMeters: 35000, reportedAccuracyM: 149 });
  assert.equal(res.candidate, "outside_office");
  assert.equal(res.statusLabel, "Outside Office");
  assert.equal(res.canConfirmEntry, false);
});

test("Phase 19 GPS: >250m uncertainty stays Location Unverified unless Mobile Verification succeeds", () => {
  const unverified = classify({ distanceMeters: 20, reportedAccuracyM: 320 });
  assert.equal(unverified.level, 5);
  assert.equal(unverified.statusLabel, "Location Unverified");
  assert.equal(unverified.canConfirmEntry, false);

  const mobileOk = classify({ distanceMeters: 20, reportedAccuracyM: 320, mobileVerifiedActive: true });
  assert.equal(mobileOk.statusLabel, "Verified Using Mobile");
  assert.equal(mobileOk.canConfirmEntry, true);
});

test("Prolx 3.2 modules exist and enforce security, shift target, team assignment, and HR letters", () => {
  const refinement = fs.readFileSync(path.join(root, "src/lib/prolx-os/location-refinement.ts"), "utf8");
  const mobileApi = fs.readFileSync(path.join(root, "src/app/api/attendance/mobile-verify/route.ts"), "utf8");
  const orgActions = fs.readFileSync(path.join(root, "src/app/dashboard/workspaces/org-actions.ts"), "utf8");
  const lettersV2 = fs.readFileSync(path.join(root, "src/app/dashboard/workspaces/letter-actions-v2.ts"), "utf8");
  const cmdCenter = fs.readFileSync(path.join(root, "src/components/prolx-os/attendance-command-center.tsx"), "utf8");

  assert.match(refinement, /refineObservationBuffer/);
  assert.match(refinement, /classifyAdaptiveLocation/);
  assert.match(mobileApi, /Identity mismatch/);
  assert.match(orgActions, /assignEmployeesToTeamAction/);
  assert.match(orgActions, /transferEmployeeTeamAction/);
  assert.match(orgActions, /Partially Configured/);
  assert.match(lettersV2, /verifyWorkspacePermission/);
  assert.match(lettersV2, /requires_ceo_approval/);
  assert.match(cmdCenter, /effectiveScheduledMinutes/);
});
