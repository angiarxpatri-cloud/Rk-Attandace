import "server-only";
import { ApiError } from "@/lib/server/http";

const hits = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) throw new ApiError(429, "Too many attempts from this terminal. Wait a moment and try again.");
  recent.push(now);
  hits.set(key, recent);
}
