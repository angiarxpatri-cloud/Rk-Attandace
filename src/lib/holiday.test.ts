import { describe, expect, it } from "vitest";
import { holidayApplies, holidayClash, holidayNextDate, holidayObserved, holidayOccurrence, type HolidayDate } from "@/lib/holiday";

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

  it("does not observe 29 February in a year that does not have that day", () => {
    const leap: HolidayDate = { date: "2024-02-29", scope: "all", departmentId: "", recurring: true };
    expect(holidayApplies(leap, "2025-02-29")).toBe(false);
    expect(holidayApplies(leap, "2028-02-29")).toBe(true);
    expect(holidayApplies(leap, "2026-02-31")).toBe(false);
  });

  it("skips 29 February in a year that does not have that day", () => {
    const leap: HolidayDate = { date: "2024-02-29", scope: "all", departmentId: "", recurring: true };
    expect(holidayOccurrence(leap, "2025")).toBe("");
    expect(holidayOccurrence(leap, "2028")).toBe("2028-02-29");
    expect(holidayNextDate(leap, "2025-03-01")).toBe("2028-02-29");
    expect(holidayOccurrence({ date: "2026-02-31", scope: "all", departmentId: "", recurring: false }, "2026")).toBe("");
  });

  it("rejects the same audience on the same month-day when either holiday repeats", () => {
    expect(holidayClash(company, { date: "2027-01-26", scope: "all", departmentId: "", recurring: false })).toBe(true);
    expect(holidayClash(company, { date: "2026-01-26", scope: "department", departmentId: "hr", recurring: true })).toBe(false);
  });
});
