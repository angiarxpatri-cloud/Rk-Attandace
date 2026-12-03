import { describe, expect, it } from "vitest";
import { isCalendarMonthDay, sessionLifetimeMs } from "@/lib/time";

describe("session lifetime", () => {
  it("keeps the configured session length up to 14 days", () => {
    expect(sessionLifetimeMs(120)).toBe(120 * 60 * 60 * 1000);
    expect(sessionLifetimeMs(1)).toBe(60 * 60 * 1000);
    expect(sessionLifetimeMs(336)).toBe(14 * 24 * 60 * 60 * 1000);
    expect(sessionLifetimeMs(400)).toBe(14 * 24 * 60 * 60 * 1000);
    expect(sessionLifetimeMs(Number.NaN)).toBe(120 * 60 * 60 * 1000);
  });
});

describe("calendar month-day", () => {
  it("accepts a real month and day, including 29 February", () => {
    expect(isCalendarMonthDay("01-01")).toBe(true);
    expect(isCalendarMonthDay("04-01")).toBe(true);
    expect(isCalendarMonthDay("02-29")).toBe(true);
    expect(isCalendarMonthDay("02-30")).toBe(false);
    expect(isCalendarMonthDay("13-01")).toBe(false);
    expect(isCalendarMonthDay("2026-04-01")).toBe(false);
  });
});
