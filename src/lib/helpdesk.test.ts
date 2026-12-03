import { describe, expect, it } from "vitest";
import { averageMinutes, canTransition, deadlineFrom, isApproaching, slaClock, visibleToEmployee } from "@/lib/helpdesk";

describe("helpdesk rules", () => {
  it("allows only the configured status path and keeps reopen closed until policy allows it", () => {
    expect(canTransition("new", "open", false)).toBe(true);
    expect(canTransition("new", "resolved", false)).toBe(false);
    expect(canTransition("resolved", "reopened", false)).toBe(false);
    expect(canTransition("resolved", "reopened", true)).toBe(true);
    expect(canTransition("in_progress", "resolved", false)).toBe(true);
  });

  it("hides internal notes from an employee view", () => {
    const rows = visibleToEmployee([
      { visibility: "public", body: "We are looking at this." },
      { visibility: "internal", body: "Vendor account number." },
    ]);
    expect(rows).toEqual([{ visibility: "public", body: "We are looking at this." }]);
  });

  it("adds clock minutes and skips a weekend in business hours", () => {
    const start = new Date("2026-01-02T11:30:00.000Z");
    const clock = deadlineFrom(start, {
      mode: "clock", minutes: 60, timeZone: "Asia/Kolkata", workStart: "09:00", workEnd: "18:00", workingDays: [1, 2, 3, 4, 5], holidays: [], excludeHolidays: false,
    });
    expect(clock?.toISOString()).toBe("2026-01-02T12:30:00.000Z");
    const business = deadlineFrom(start, {
      mode: "business", minutes: 120, timeZone: "Asia/Kolkata", workStart: "09:00", workEnd: "18:00", workingDays: [1, 2, 3, 4, 5], holidays: [], excludeHolidays: true,
    });
    expect(business?.toISOString()).toBe("2026-01-05T04:30:00.000Z");
  });

  it("freezes the SLA clock while paused and leaves averages empty when there are no samples", () => {
    const now = new Date("2026-01-02T12:00:00.000Z");
    const paused = slaClock(now, "2026-01-02T11:30:00.000Z", 0, "2026-01-02T11:00:00.000Z");
    expect(paused.state).toBe("within");
    expect(paused.effectiveDeadline).toBe("2026-01-02T12:30:00.000Z");
    expect(isApproaching(30 * 60_000, null)).toBe(false);
    expect(isApproaching(30 * 60_000, 60)).toBe(true);
    expect(averageMinutes([])).toBeNull();
    expect(averageMinutes([10, 30])).toBe(20);
  });
});