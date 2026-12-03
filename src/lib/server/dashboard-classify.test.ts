import { describe, expect, it } from "vitest";
import { classify, type Workspace } from "@/lib/server/insights";
import type { CompanySettings, Employee, Shift } from "@/types";

const night = {
  id: "night",
  startTime: "22:00",
  endTime: "06:00",
  graceMinutes: 10,
  weeklyOff: [0],
} as Shift;

const day = {
  id: "day",
  startTime: "09:00",
  endTime: "18:00",
  graceMinutes: 10,
  weeklyOff: [0],
} as Shift;

function person(shiftId: string) {
  return {
    id: "e1",
    status: "active",
    joiningDate: "2020-01-01",
    departmentId: "d1",
    shiftId,
    weeklyOff: [],
  } as unknown as Employee;
}

function workspace(now: string, shift: Shift): Workspace {
  return {
    settings: { timezone: "Asia/Kolkata", workingDays: [1, 2, 3, 4, 5, 6] } as CompanySettings,
    employees: [],
    attendance: new Map(),
    leaves: new Map(),
    shifts: new Map([[shift.id, shift]]),
    departments: new Map(),
    holidays: [],
    assignments: [],
    today: "2026-12-03",
    now: new Date(now),
  };
}

describe("dashboard attendance classification", () => {
  it("does not count a night-shift employee absent before 22:00", () => {
    expect(classify(person("night"), "2026-12-03", workspace("2026-12-03T04:30:00.000Z", night))).toBeNull();
  });

  it("counts a night-shift employee absent after the shift has started with no punch", () => {
    expect(classify(person("night"), "2026-12-03", workspace("2026-12-03T17:00:00.000Z", night))).toBe("absent");
  });

  it("does not count a day-shift employee absent before the shift starts", () => {
    expect(classify(person("day"), "2026-12-03", workspace("2026-12-03T02:30:00.000Z", day))).toBeNull();
  });
});
