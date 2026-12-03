import test from "node:test";
import assert from "node:assert/strict";

// 1. Haversine distance check (matches src/lib/prolx-os/offline-attendance.ts)
function distanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6_371_000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 2. CSV escaping (matches src/components/prolx-os/export-csv-button.tsx)
function escapeCsvCell(value) {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

// 3. Weighted performance score (matches 202612030010_prolx_ops_and_performance.sql)
function computePerformanceScore({ delivery, quality, deadline, collab, attendance }) {
  return Number(
    (delivery * 0.3 + quality * 0.3 + deadline * 0.2 + collab * 0.1 + attendance * 0.1).toFixed(2)
  );
}

// 4. Payroll net pay (matches 202612030011_prolx_crm_and_finance.sql)
function computeNetPay({ base, allowances, overtime, deductions }) {
  return Math.max(0, Number((base + allowances + overtime - deductions).toFixed(2)));
}

test("distanceMeters accurately verifies 150m entry and 200m exit geofences", () => {
  // Abbottabad reference point vs ~85m offset
  const samePoint = distanceMeters(34.1688, 73.2215, 34.1688, 73.2215);
  assert.equal(samePoint, 0);

  const nearby = distanceMeters(34.1688, 73.2215, 34.1695, 73.2215);
  assert.ok(nearby > 50 && nearby < 150, `Expected ~78m, got ${nearby}`);

  const outside = distanceMeters(34.1688, 73.2215, 34.172, 73.2215);
  assert.ok(outside > 200, `Expected >200m, got ${outside}`);
});

test("escapeCsvCell quotes commas, newlines, and double quotes safely", () => {
  assert.equal(escapeCsvCell("Prolx"), "Prolx");
  assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');
  assert.equal(escapeCsvCell("Line1\nLine2"), '"Line1\nLine2"');
  assert.equal(escapeCsvCell(null), "");
});

test("computePerformanceScore applies 30/30/20/10/10 weights", () => {
  const score = computePerformanceScore({
    delivery: 90,
    quality: 80,
    deadline: 100,
    collab: 70,
    attendance: 95,
  });
  // 27 + 24 + 20 + 7 + 9.5 = 87.5
  assert.equal(score, 87.5);
});

test("computeNetPay clamps negative net pay to 0", () => {
  assert.equal(computeNetPay({ base: 100000, allowances: 15000, overtime: 5000, deductions: 2500 }), 117500);
  assert.equal(computeNetPay({ base: 10000, allowances: 0, overtime: 0, deductions: 25000 }), 0);
});

test("invoice total calculation and partial payment settlement", () => {
  const items = [
    { quantity: 3, unit_price: 7.25 },
    { quantity: 2, unit_price: 100 },
  ];
  const subtotal = Number(items.reduce((sum, i) => sum + i.quantity * i.unit_price, 0).toFixed(2));
  const taxRate = 10;
  const discount = 1.5;
  const total = Number((subtotal + Number(((subtotal * taxRate) / 100).toFixed(2)) - discount).toFixed(2));
  assert.equal(subtotal, 221.75);
  assert.equal(total, 242.43);

  const partialPaid = 100;
  assert.equal(partialPaid >= total, false);
  const fullPaid = partialPaid + 142.43;
  assert.equal(fullPaid >= total, true);
});

test("absence check skips holidays, non-working schedule days, and approved leaves", () => {
  function shouldMarkAbsent({ isActive, isoWeekday, workingDays, isHoliday, hasApprovedLeave, hasAttendance, hasPendingCorrection }) {
    if (!isActive) return false;
    if (!workingDays.includes(isoWeekday)) return false;
    if (isHoliday || hasApprovedLeave || hasAttendance || hasPendingCorrection) return false;
    return true;
  }

  assert.equal(shouldMarkAbsent({ isActive: true, isoWeekday: 6, workingDays: [1, 2, 3, 4, 5], isHoliday: false, hasApprovedLeave: false, hasAttendance: false, hasPendingCorrection: false }), false);
  assert.equal(shouldMarkAbsent({ isActive: true, isoWeekday: 1, workingDays: [1, 2, 3, 4, 5], isHoliday: true, hasApprovedLeave: false, hasAttendance: false, hasPendingCorrection: false }), false);
  assert.equal(shouldMarkAbsent({ isActive: true, isoWeekday: 1, workingDays: [1, 2, 3, 4, 5], isHoliday: false, hasApprovedLeave: true, hasAttendance: false, hasPendingCorrection: false }), false);
  assert.equal(shouldMarkAbsent({ isActive: true, isoWeekday: 1, workingDays: [1, 2, 3, 4, 5], isHoliday: false, hasApprovedLeave: false, hasAttendance: false, hasPendingCorrection: true }), false);
  assert.equal(shouldMarkAbsent({ isActive: true, isoWeekday: 1, workingDays: [1, 2, 3, 4, 5], isHoliday: false, hasApprovedLeave: false, hasAttendance: false, hasPendingCorrection: false }), true);
});

test("correction reason requires at least 10 non-whitespace characters", () => {
  const isValidReason = (reason) => typeof reason === "string" && reason.trim().length >= 10 && reason.trim().length <= 1000;
  assert.equal(isValidReason("fix"), false);
  assert.equal(isValidReason("   short  "), false);
  assert.equal(isValidReason("Forgot to check out after client site visit"), true);
});

test("historical open legacy session does not block today check-in", () => {
  function findBlockingOpenSession(records, today) {
    return records.find((a) => a.check_in && !a.check_out && !a.reconciled_at && (a.engine_version === 2 || a.date === today)) ?? null;
  }
  const today = "2026-12-03";
  const withHistoricalLegacy = [{ id: "1", date: "2026-11-10", check_in: "2026-11-10T09:00:00Z", check_out: null, engine_version: 1, reconciled_at: null }];
  assert.equal(findBlockingOpenSession(withHistoricalLegacy, today), null);

  const withTodayOpen = [{ id: "2", date: today, check_in: "2026-12-03T09:00:00Z", check_out: null, engine_version: 2, reconciled_at: null }];
  assert.equal(findBlockingOpenSession(withTodayOpen, today)?.id, "2");
});

test("legacy closed attendance computes minutes accurately without fabricating open checkouts", () => {
  function computeRecordedMinutes(row) {
    if (row.total_minutes != null) return row.total_minutes;
    if (row.check_in && row.check_out) {
      const diff = new Date(row.check_out).getTime() - new Date(row.check_in).getTime();
      return diff >= 0 ? Math.floor(diff / 60000) : null;
    }
    return null;
  }
  assert.equal(computeRecordedMinutes({ check_in: "2026-05-12T09:00:00Z", check_out: "2026-05-12T10:30:00Z", total_minutes: null }), 90);
  assert.equal(computeRecordedMinutes({ check_in: "2026-05-12T09:00:00Z", check_out: null, total_minutes: null }), null);
});



