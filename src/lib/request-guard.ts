const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Browser CSRF check. A request with no Origin and no Fetch Metadata site is treated as non-browser. */
export function mutationAllowed(input: { method: string; pathname: string; site: string | null; origin: string | null; host: string }) {
  if (!input.pathname.startsWith("/api/")) return true;
  if (!MUTATING.has(input.method)) return true;
  if (input.site === "cross-site") return false;
  if (input.origin) {
    try {
      return new URL(input.origin).host === input.host;
    } catch {
      return false;
    }
  }
  if (input.site === "same-site") return false;
  return true;
}

export function bootstrapClaim(state: { pending?: boolean; done?: boolean; startedAtMs?: number } | null, now: number) {
  if (state?.done) return "done" as const;
  if (state?.pending && now - Number(state.startedAtMs ?? now) < 120_000) return "busy" as const;
  return "claim" as const;
}

export function faceProviderUrlAllowed(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "metadata.google.internal" || host === "0.0.0.0") return false;
  if (host === "::1" || host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd")) return false;
  const parts = host.split(".").map(Number);
  if (parts.length === 4 && parts.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) {
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 192 && b === 168) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
  }
  return true;
}
