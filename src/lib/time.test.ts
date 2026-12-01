import { describe, expect, it } from "vitest";
import { sessionLifetimeMs } from "@/lib/time";

describe("session lifetime", () => {
  it("keeps the configured session length up to 14 days", () => {
    expect(sessionLifetimeMs(120)).toBe(120 * 60 * 60 * 1000);
    expect(sessionLifetimeMs(1)).toBe(60 * 60 * 1000);
    expect(sessionLifetimeMs(336)).toBe(14 * 24 * 60 * 60 * 1000);
    expect(sessionLifetimeMs(400)).toBe(14 * 24 * 60 * 60 * 1000);
    expect(sessionLifetimeMs(Number.NaN)).toBe(120 * 60 * 60 * 1000);
  });
});
