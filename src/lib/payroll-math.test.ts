import { describe, expect, it } from "vitest";
import { earlyMinutesFor, lateMinutesFor, resolveAttendance, scheduledMinutes, workedMinutes } from "@/lib/attendance-calc";
import { assemblePayroll, creditPayrollDay, leaveCountsAsUnpaid, paidWeeklyOff, payrollDivisor, payrollFactor, priceStructure, structureEffectiveOn } from "@/lib/payroll-math";
import { eachDate } from "@/lib/time";
import { monthsIntoLeaveYear, openingAllocation } from "@/lib/leave-balance";
import { companyBusinessDate } from "@/lib/time";
import type { Shift } from "@/types";

const shift = {
  startTime: "09:00",
  endTime: "18:00",
  breakMinutes: 60,
  graceMinutes: 10,
  weeklyOff: [0],
  overtimeEligible: true,
  workingDays: [1, 2, 3, 4, 5, 6],
} as Shift;

describe("attendance", () => {
  it("treats an overnight shift as longer than the clock difference", () => {
    expect(scheduledMinutes({ startTime: "22:00", endTime: "06:00", breakMinutes: 30 })).toBe(450);
  });

  it("counts late minutes after grace in the company timezone", () => {
    const checkIn = new Date("2026-11-30T04:00:00.000Z");
    expect(lateMinutesFor(checkIn, shift, "Asia/Kolkata")).toBe(20);
  });

  it("does not mark a full day late when the employee is on time", () => {
    const checkIn = new Date("2026-11-30T03:30:00.000Z");
    const checkOut = new Date("2026-11-30T12:30:00.000Z");
    const result = resolveAttendance({ shift, checkIn, checkOut, timeZone: "Asia/Kolkata", fullDayMinMinutes: 420, halfDayMinMinutes: 240, onWeeklyOff: false });
    expect(result.status).toBe("present");
    expect(result.lateMinutes).toBe(0);
  });

  it("counts an early departure after grace and a night-shift arrival after midnight", () => {
    const leftEarly = new Date("2026-11-30T11:30:00.000Z");
    expect(earlyMinutesFor(leftEarly, shift, "Asia/Kolkata")).toBe(50);
    const night = { ...shift, startTime: "22:00", endTime: "06:00" };
    const afterMidnight = new Date("2026-11-30T19:00:00.000Z");
    expect(lateMinutesFor(afterMidnight, night, "Asia/Kolkata")).toBe(140);
    expect(workedMinutes(new Date("2026-11-30T12:00:00.000Z"), new Date("2026-11-30T03:00:00.000Z"), 60)).toBe(0);
  });

  it("marks a short day absent and an open session as not early", () => {
    const checkIn = new Date("2026-11-30T03:30:00.000Z");
    const checkOut = new Date("2026-11-30T05:00:00.000Z");
    const short = resolveAttendance({ shift, checkIn, checkOut, timeZone: "Asia/Kolkata", fullDayMinMinutes: 420, halfDayMinMinutes: 240, onWeeklyOff: false });
    expect(short.status).toBe("absent");
    const open = resolveAttendance({ shift, checkIn, checkOut: null, timeZone: "Asia/Kolkata", fullDayMinMinutes: 420, halfDayMinMinutes: 240, onWeeklyOff: false });
    expect(open.openSession).toBe(true);
    expect(open.earlyMinutes).toBe(0);
    expect(open.workMinutes).toBeNull();
  });

  it("counts overtime after the company minute threshold when one is set", () => {
    const checkIn = new Date("2026-11-30T03:30:00.000Z");
    const checkOut = new Date("2026-11-30T13:30:00.000Z");
    const base = { shift, checkIn, checkOut, timeZone: "Asia/Kolkata", fullDayMinMinutes: 420, halfDayMinMinutes: 240, onWeeklyOff: false };
    expect(resolveAttendance(base).overtimeMinutes).toBe(60);
    expect(resolveAttendance({ ...base, overtimeAfterMinutes: 500 }).overtimeMinutes).toBe(40);
    expect(resolveAttendance({ ...base, overtimeAfterMinutes: 600 }).overtimeMinutes).toBe(0);
    expect(resolveAttendance({ ...base, onWeeklyOff: true, overtimeAfterMinutes: 600 }).overtimeMinutes).toBe(540);
  });
});

describe("payroll price", () => {
  it("prices percent earnings from basic and keeps employer contributions out of net", () => {
    const priced = priceStructure([
      { code: "basic", name: "Basic", kind: "earning", method: "fixed", value: 20000 },
      { code: "hra", name: "HRA", kind: "earning", method: "percent", value: 50, percentOf: "basic" },
      { code: "pf", name: "PF", kind: "deduction", method: "percent", value: 12, percentOf: "basic" },
      { code: "epf", name: "Employer PF", kind: "employer", method: "percent", value: 12, percentOf: "basic" },
    ]);
    expect(priced.gross).toBe(30000);
    expect(priced.deductionTotal).toBe(2400);
    expect(priced.net).toBe(27600);
    expect(priced.ctc).toBe(388800);
  });

  it("prices a percent-of-gross earning from the other earnings and uses the full gross for deductions", () => {
    const priced = priceStructure([
      { code: "basic", name: "Basic", kind: "earning", method: "fixed", value: 20000 },
      { code: "special", name: "Special", kind: "earning", method: "percent", value: 10, percentOf: "gross" },
      { code: "pt", name: "Professional tax", kind: "deduction", method: "percent", value: 1, percentOf: "gross" },
    ]);
    expect(priced.lines.find((line) => line.code === "special")?.amount).toBe(2000);
    expect(priced.gross).toBe(22000);
    expect(priced.deductionTotal).toBe(220);
    expect(priced.net).toBe(21780);
  });
});

describe("salary revision selection", () => {
  const profile = {
    structureId: "future",
    effectiveFrom: "2026-12-01",
    revisions: [
      { structureId: "old", effectiveFrom: "2026-01-01" },
      { structureId: "future", effectiveFrom: "2026-12-01" },
    ],
  };

  it("uses the latest revision that has already started by the end of the payroll month", () => {
    expect(structureEffectiveOn(profile, "2026-11-30")).toBe("old");
    expect(structureEffectiveOn(profile, "2026-12-31")).toBe("future");
    expect(structureEffectiveOn({ structureId: "only", effectiveFrom: "2026-04-01" }, "2026-03-31")).toBe("");
  });
});

describe("payroll day credit", () => {
  const base = { today: "2026-11-30", date: "2026-11-30", holidayPaid: false, weeklyOffPaid: false, leave: null, record: null, countOvertime: false };

  it("pays a full approved leave day and ignores a punch", () => {
    const credit = creditPayrollDay({ ...base, leave: { halfDay: false, unpaid: false }, record: { status: "present", lateMinutes: 20, earlyMinutes: 0, overtimeMinutes: 30 } });
    expect(credit.paid).toBe(1);
    expect(credit.late).toBe(0);
  });

  it("keeps the worked half when leave covers only half the day", () => {
    const credit = creditPayrollDay({ ...base, leave: { halfDay: true, unpaid: false }, record: { status: "present", lateMinutes: 0, earlyMinutes: 0, overtimeMinutes: 0 } });
    expect(credit.paid).toBe(1);
    expect(credit.unpaid).toBe(0);
  });

  it("marks the other half unpaid when a half-day leave has no punch", () => {
    const credit = creditPayrollDay({ ...base, leave: { halfDay: true, unpaid: false } });
    expect(credit.paid).toBe(0.5);
    expect(credit.unpaid).toBe(0.5);
  });

  it("does not turn a half-day punch into a full unpaid day", () => {
    const credit = creditPayrollDay({ ...base, record: { status: "half_day", lateMinutes: 0, earlyMinutes: 40, overtimeMinutes: 0 } });
    expect(credit.paid).toBe(0.5);
    expect(credit.unpaid).toBe(0);
    expect(credit.early).toBe(1);
  });

  it("counts a future working day as paid before it happens", () => {
    expect(creditPayrollDay({ ...base, date: "2026-12-02" }).paid).toBe(1);
  });
});

describe("payroll settlement", () => {
  const earning = { code: "basic", name: "Basic", kind: "earning", amount: 30000 };

  it("pays the full monthly amount when every calendar day is paid", () => {
    const settled = assemblePayroll({ lines: [earning], basic: 30000, gross: 30000, factor: payrollFactor(30, payrollDivisor("calendar", 30, 26, 30)) });
    expect(settled.gross).toBe(30000);
    expect(settled.totalDeductions).toBe(0);
    expect(settled.net).toBe(30000);
  });

  it("reduces a 30-day month by one thousand for one unpaid day", () => {
    const settled = assemblePayroll({ lines: [earning], basic: 30000, gross: 30000, factor: payrollFactor(29, 30) });
    expect(settled.gross).toBe(29000);
    expect(settled.net).toBe(29000);
  });

  it("reduces a 30-day month by two thousand five hundred for two and a half unpaid days", () => {
    const settled = assemblePayroll({ lines: [earning], basic: 30000, gross: 30000, factor: payrollFactor(27.5, 30) });
    expect(settled.gross).toBe(27500);
    expect(settled.net).toBe(27500);
  });

  it("subtracts an authorized deduction once and keeps an employer contribution out of net pay", () => {
    const settled = assemblePayroll({
      lines: [earning, { code: "pf", name: "PF", kind: "deduction", amount: 2000 }, { code: "epf", name: "Employer PF", kind: "employer", amount: 2000 }],
      basic: 30000,
      gross: 30000,
      factor: 1,
    });
    expect(settled.totalDeductions).toBe(2000);
    expect(settled.net).toBe(28000);
    expect(settled.lines.find((line) => line.code === "epf")?.amount).toBe(2000);
  });

  it("adds a separate earning adjustment without deducting it again", () => {
    const settled = assemblePayroll({
      lines: [earning, { code: "pf", name: "PF", kind: "deduction", amount: 2000 }],
      basic: 30000,
      gross: 30000,
      factor: 1,
      adjustments: [{ kind: "earning", amount: 1500 }],
    });
    expect(settled.gross).toBe(31500);
    expect(settled.totalDeductions).toBe(2000);
    expect(settled.net).toBe(29500);
  });

  it("prorates a mid-month joiner against the full calendar month, including leap and non-leap February", () => {
    expect(eachDate("2024-02-01", "2024-02-29")).toHaveLength(29);
    expect(eachDate("2026-02-01", "2026-02-28")).toHaveLength(28);
    expect(eachDate("2026-02-15", "2026-02-28")).toHaveLength(14);
    const settled = assemblePayroll({ lines: [earning], basic: 30000, gross: 30000, factor: payrollFactor(14, 28) });
    expect(settled.net).toBe(15000);
  });

  it("does not raise pay above the monthly structure when paid days exceed a fixed divisor", () => {
    expect(payrollFactor(30, 26)).toBe(1);
    expect(payrollFactor(25, 26)).toBeCloseTo(25 / 26, 10);
  });

  it("rounds each prorated component to paise, so three equal thirds sum to one paisa less", () => {
    const third = { code: "part", name: "Part", kind: "earning", amount: 10000 };
    const settled = assemblePayroll({ lines: [third, { ...third, code: "part-2" }, { ...third, code: "part-3" }], basic: 30000, gross: 30000, factor: 1 / 3 });
    expect(settled.lines.map((line) => line.amount)).toEqual([3333.33, 3333.33, 3333.33]);
    expect(settled.gross).toBe(9999.99);
  });

  it("leaves a negative net payable visible when deductions exceed earnings", () => {
    const settled = assemblePayroll({
      lines: [{ code: "basic", name: "Basic", kind: "earning", amount: 1000 }, { code: "adv", name: "Advance", kind: "deduction", amount: 2500 }],
      basic: 1000,
      gross: 1000,
      factor: 1,
    });
    expect(settled.net).toBe(-1500);
  });

  it("applies a wage ceiling to the full component and then the attendance factor", () => {
    const settled = assemblePayroll({
      lines: [{ code: "pf", name: "PF", kind: "deduction", amount: 0, statutoryCode: "epf" }],
      basic: 40000,
      gross: 40000,
      factor: 0.5,
      statutory: [{ code: "epf", effectiveFrom: "2026-01-01", wageCeiling: 15000, employeeRate: 12, employerRate: 12 }],
    });
    expect(settled.lines[0]?.amount).toBe(900);
    expect(settled.net).toBe(-900);
  });

  it("treats a company closed day as a weekly off even when the shift lists a different day", () => {
    expect(paidWeeklyOff({ weekday: 0, weeklyOff: [6], workingDays: [1, 2, 3, 4, 5, 6], countAsPaid: true })).toBe(true);
    expect(paidWeeklyOff({ weekday: 6, weeklyOff: [6], workingDays: [1, 2, 3, 4, 5, 6], countAsPaid: true })).toBe(true);
    expect(paidWeeklyOff({ weekday: 1, weeklyOff: [6], workingDays: [1, 2, 3, 4, 5, 6], countAsPaid: true })).toBe(false);
    expect(paidWeeklyOff({ weekday: 0, weeklyOff: [0], workingDays: [1, 2, 3, 4, 5, 6], countAsPaid: false })).toBe(false);
  });
});

describe("unpaid leave payroll flag", () => {
  it("treats every non-deducting leave type as unpaid when the payroll policy says so", () => {
    expect(leaveCountsAsUnpaid(false, true)).toBe(true);
    expect(leaveCountsAsUnpaid(true, true)).toBe(false);
    expect(leaveCountsAsUnpaid(false, false)).toBe(false);
  });
});

describe("leave opening balance", () => {
  it("accrues a monthly allowance through the current leave-year month and carries the capped remainder", () => {
    expect(monthsIntoLeaveYear("2026-06-15", "01-01")).toBe(6);
    expect(openingAllocation({ annualAllowance: 12, accrual: "monthly", carryForwardLimit: 12, unused: 4, monthsIntoYear: 6 })).toBe(10);
    expect(openingAllocation({ annualAllowance: 12, accrual: "yearly", carryForwardLimit: 0, unused: 4, monthsIntoYear: 6 })).toBe(12);
    expect(openingAllocation({ annualAllowance: 182, accrual: "none", carryForwardLimit: 0, unused: 10, monthsIntoYear: 6 })).toBe(182);
  });
});

describe("business date", () => {
  it("keeps the calendar date when the boundary is midnight", () => {
    expect(companyBusinessDate("Asia/Kolkata", "00:00", new Date("2026-11-30T20:30:00.000Z"))).toBe("2026-12-01");
  });
});
