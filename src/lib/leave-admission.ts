export type OpenLeave = {
  id: string;
  employeeId: string;
  status: string;
  type: string;
  startDate: string;
  endDate: string;
  days: number;
  clientRequestId?: string;
};

const BLOCKING = new Set(["pending", "approved", "info_requested"]);
const RESERVED = new Set(["pending", "info_requested"]);

export function overlappingLeave(existing: OpenLeave[], startDate: string, endDate: string) {
  return existing.find((leave) => BLOCKING.has(leave.status) && leave.startDate <= endDate && startDate <= leave.endDate);
}

export function reservedLeaveDays(existing: OpenLeave[], type: string) {
  return existing
    .filter((leave) => RESERVED.has(leave.status) && leave.type === type)
    .reduce((sum, leave) => sum + leave.days, 0);
}

export type LeaveAdmission =
  | { ok: true; replayId?: string; replayDays?: number }
  | { ok: false; message: string };

/** Pure decision used inside the per-employee leave transaction. Balance is still deducted only on approval. */
export function admitLeave(existing: OpenLeave[], input: {
  employeeId: string;
  type: string;
  startDate: string;
  endDate: string;
  days: number;
  paid: boolean;
  clientRequestId?: string;
  remaining: number;
}): LeaveAdmission {
  if (input.clientRequestId) {
    const same = existing.find((leave) => leave.clientRequestId === input.clientRequestId && leave.employeeId === input.employeeId);
    if (same) return { ok: true, replayId: same.id, replayDays: same.days };
  }
  if (overlappingLeave(existing, input.startDate, input.endDate)) {
    return { ok: false, message: "This overlaps a pending or approved leave request." };
  }
  if (input.paid && input.remaining - reservedLeaveDays(existing, input.type) < input.days) {
    return { ok: false, message: "There is not enough leave balance for this request." };
  }
  return { ok: true };
}
