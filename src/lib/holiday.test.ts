import { describe, expect, it } from "vitest";
import { holidayClash, holidayNextDate, holidayObserved, holidayOccurrence, type HolidayDate } from "@/lib/holiday";

const company: HolidayDate = { date: "2026-01-26", scope: "all", departmentId: "", recurring: true };

describe("holidays", () => {
  it("places a recurring holiday on the selected year", () => {
    expect(holidayOccurrence(company, "2027")).toBe("2027-01-26");
    expect(holidayNextDate(company, "2026-12-01")).toBe("2027-01-26");
    expect(holidayNextDate({ date: "2026-11-01", scope: "all", departmentId: "", recurring: false }, "2026-12-01")).toBe("");
  });

  it("treats a past occurrence as already applied", () => {
    expect(holidayObserved(company, "2026-12-01")).toBe(true);
    expect(holidayObserved({ ...company, date: "2026-12-25" }, "2026-12-01")).toBe(false);
    expect(holidayObserved({ date: "2026-11-01", scope: "all", departmentId: "", recurring: false }, "2026-12-01")).toBe(true);
  });

  it("rejects the same audience on the same month-day when either holiday repeats", () => {
    expect(holidayClash(company, { date: "2027-01-26", scope: "all", departmentId: "", recurring: false })).toBe(true);
    expect(holidayClash(company, { date: "2026-01-26", scope: "department", departmentId: "hr", recurring: true })).toBe(false);
  });
});
