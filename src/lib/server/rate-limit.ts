import "server-only";
import { ApiError } from "@/lib/server/http";

const hits = new Map<string, number[]>();
const RETAIN_MS = 15 * 60_000;

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  if (hits.size > 500) {
    for (const [name, stamps] of hits) {
      if (stamps.every((stamp) => now - stamp > RETAIN_MS)) hits.delete(name);
    }
  }
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) throw new ApiError(429, "Too many attempts from this terminal. Wait a moment and try again.");
  recent.push(now);
  hits.set(key, recent);
}
