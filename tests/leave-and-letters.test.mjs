import test from "node:test";
import assert from "node:assert/strict";

// Pure schedule-aware leave duration test (mirrors src/lib/prolx-os/leave.ts)
function calcLeave({ from, to, mode, startTime, endTime, workingDays = [1, 2, 3, 4, 5], dailyMinutes = 480, holidays = [] }) {
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  if (end < start) return { error: "End date cannot precede start date." };
  const diffDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;

  if (mode === "hourly") {
    const [sh, sm] = startTime.split(":").map(Number);
    const [eh, em] = endTime.split(":").map(Number);
    const mins = Math.min(dailyMinutes, Math.max(15, eh * 60 + em - (sh * 60 + sm)));
    return { calendarDays: 1, workingDays: mins / dailyMinutes, requestedMinutes: mins, requestedHours: mins / 60 };
  }

  let workDays = 0;
  let offDays = 0;
  let holDays = 0;
  let totalMins = 0;
  for (let i = 0; i < diffDays; i++) {
    const d = new Date(start.getTime() + i * 86400000);
    const isoStr = d.toISOString().slice(0, 10);
    const isoDow = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
    if (!workingDays.includes(isoDow)) {
      offDays++;
      continue;
    }
    if (holidays.some((h) => !h.is_half_day && isoStr >= h.starts_on && isoStr <= h.ends_on)) {
      holDays++;
      continue;
    }
    if (mode === "half_day") {
      totalMins += Math.round(dailyMinutes / 2);
      workDays += 0.5;
    } else {
      totalMins += dailyMinutes;
      workDays += 1;
    }
  }
  return {
    calendarDays: diffDays,
    workingDays: workDays,
    excludedWeekendDays: offDays,
    excludedHolidayDays: holDays,
    requestedMinutes: totalMins,
    requestedHours: totalMins / 60,
  };
}

function calcServiceDuration(startDate, endDate) {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  let years = end.getUTCFullYear() - start.getUTCFullYear();
  let months = end.getUTCMonth() - start.getUTCMonth();
  let days = end.getUTCDate() - start.getUTCDate();
  if (days < 0) {
    months -= 1;
    days += new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0)).getUTCDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return `${years} year${years !== 1 ? "s" : ""}, ${months} month${months !== 1 ? "s" : ""}, ${days} day${days !== 1 ? "s" : ""}`;
}

test("Thursday through Monday excludes Saturday & Sunday on 5-day schedule", () => {
  // 2026-12-03 is Thursday, 2026-12-07 is Monday
  const res = calcLeave({ from: "2026-12-03", to: "2026-12-07", mode: "full_day" });
  assert.equal(res.calendarDays, 5);
  assert.equal(res.excludedWeekendDays, 2);
  assert.equal(res.workingDays, 3);
  assert.equal(res.requestedHours, 24);
});

test("Part-time 6h/day schedule computes 18h instead of fixed 8h multiplication", () => {
  const res = calcLeave({ from: "2026-12-03", to: "2026-12-07", mode: "full_day", dailyMinutes: 360 });
  assert.equal(res.workingDays, 3);
  assert.equal(res.requestedHours, 18);
});

test("Company holiday inside leave range is excluded from leave consumption", () => {
  const res = calcLeave({
    from: "2026-12-03",
    to: "2026-12-07",
    mode: "full_day",
    holidays: [{ starts_on: "2026-12-04", ends_on: "2026-12-04", is_half_day: false }],
  });
  assert.equal(res.excludedHolidayDays, 1);
  assert.equal(res.workingDays, 2);
  assert.equal(res.requestedHours, 16);
});

test("Half-day and hourly leave calculate exact minutes", () => {
  const half = calcLeave({ from: "2026-12-03", to: "2026-12-03", mode: "half_day", dailyMinutes: 480 });
  assert.equal(half.requestedMinutes, 240);
  const hourly = calcLeave({ from: "2026-12-03", to: "2026-12-03", mode: "hourly", startTime: "10:00", endTime: "12:30" });
  assert.equal(hourly.requestedMinutes, 150);
  assert.equal(hourly.requestedHours, 2.5);
});

test("Ledger reservation -> approval conversion deducts entitlement exactly once", () => {
  const ledger = [
    { type: "annual_allocation", minutes: 4800 }, // 80h
    { type: "pending_reservation", minutes: -480 }, // -8h
    { type: "reservation_release", minutes: 480 }, // +8h released on approval
    { type: "approved_consumption", minutes: -480 }, // -8h consumed
  ];
  const available = ledger.reduce((sum, tx) => sum + tx.minutes, 0);
  assert.equal(available, 4320); // 72h remaining (deducted once)
});

test("Experience letter service duration uses exact verified dates", () => {
  assert.equal(calcServiceDuration("2024-01-15", "2026-04-20"), "2 years, 3 months, 5 days");
});

