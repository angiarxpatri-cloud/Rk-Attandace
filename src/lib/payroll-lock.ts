const LOCKED = new Set(["FINALIZED", "PAID"]);
const NEEDS_REOPEN = new Set(["PENDING_APPROVAL", "APPROVED"]);

export function payrollCalculationClaim(input: {
  status: string;
  calculating: boolean;
  startedAtMs: number;
  now: number;
  staleMs?: number;
}) {
  if (LOCKED.has(input.status)) return "locked" as const;
  if (NEEDS_REOPEN.has(input.status)) return "reopen" as const;
  const staleMs = input.staleMs ?? 10 * 60 * 1000;
  if (input.calculating && input.now - input.startedAtMs < staleMs) return "busy" as const;
  return "ok" as const;
}

/** A repeated status call that already landed can finish record updates without a second transition. */
export function payrollStatusStep(current: string, from: string[], to: string) {
  if (current === to) return "resume" as const;
  if (!from.includes(current)) return "reject" as const;
  return "transition" as const;
}
