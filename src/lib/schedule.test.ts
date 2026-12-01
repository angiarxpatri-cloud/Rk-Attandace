import { describe, expect, it } from "vitest";
import { scheduleIsDue } from "@/lib/time";

describe("announcement schedule", () => {
  it("publishes when the company clock reaches the scheduled minute", () => {
    expect(scheduleIsDue("2026-12-01T18:00", "2026-12-01T18:00")).toBe(true);
    expect(scheduleIsDue("2026-12-01T18:00", "2026-12-01T17:59")).toBe(false);
    expect(scheduleIsDue("", "2026-12-01T18:00")).toBe(false);
  });
});
