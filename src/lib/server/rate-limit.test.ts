import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

describe("rateLimit", () => {
  it("allows a key until its limit, then rejects the next call", () => {
    const key = `unit:${crypto.randomUUID()}`;
    rateLimit(key, 2, 60_000);
    rateLimit(key, 2, 60_000);
    expect(() => rateLimit(key, 2, 60_000)).toThrow(ApiError);
  });
});
