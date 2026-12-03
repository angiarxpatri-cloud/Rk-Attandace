import { addDays, minutesFromClock, weekdayFromDateString, zonedDateTimeToUtc, zonedParts } from "@/lib/time";

export const TICKET_STATUSES = ["new", "open", "assigned", "in_progress", "pending_employee", "pending_vendor", "resolved", "closed", "reopened", "cancelled"] as const;
export const TICKET_PRIORITIES = ["low", "medium", "high", "critical"] as const;
export const COMMENT_VISIBILITY = ["public", "internal"] as const;

export const TICKET_TRANSITIONS: Record<string, string[]> = {
  new: ["open", "cancelled"],
  open: ["assigned", "in_progress", "cancelled"],
  assigned: ["in_progress", "pending_employee", "pending_vendor", "cancelled"],
  in_progress: ["pending_employee", "pending_vendor", "resolved", "cancelled"],
  pending_employee: ["in_progress", "resolved", "cancelled"],
  pending_vendor: ["in_progress", "resolved", "cancelled"],
  resolved: ["closed", "reopened"],
  reopened: ["assigned", "in_progress", "resolved", "cancelled"],
  closed: ["reopened"],
  cancelled: [],
};

export const TERMINAL_STATUSES = new Set(["resolved", "closed", "cancelled"]);
export const PAUSE_STATUSES = new Set(["pending_employee", "pending_vendor"]);

export const STANDARD_TICKET_CATEGORIES = [
  { name: "IT Support", group: "it", subcategories: ["Desktop / Laptop", "Printer / Scanner", "Network / Internet", "Email", "Software", "Server", "Login / Access", "CCTV / Security", "Hardware", "Other"] },
  { name: "HR Support", group: "hr", subcategories: ["Salary Query", "Leave Query", "Attendance Correction Request", "Employee Documents", "Payroll Query", "Other"] },
  { name: "Administration", group: "administration", subcategories: ["Office Maintenance", "Furniture", "Electricity", "Facility", "Housekeeping", "Other"] },
] as const;

export function canTransition(from: string, to: string, allowReopen: boolean) {
  const allowed = TICKET_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) return false;
  if (to === "reopened" && !allowReopen) return false;
  return true;
}

export function visibleToEmployee<T extends { visibility: string }>(rows: T[]) {
  return rows.filter((row) => row.visibility === "public");
}

export function averageMinutes(values: number[]) {
  if (values.length === 0) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

export type DeadlineInput = {
  mode: "clock" | "business";
  minutes: number;
  timeZone: string;
  workStart: string;
  workEnd: string;
  workingDays: number[];
  holidays: string[];
  excludeHolidays: boolean;
};

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function stamp(date: string, time: string, timeZone: string) {
  return zonedDateTimeToUtc(date, time, timeZone).getTime();
}

export function deadlineFrom(start: Date, input: DeadlineInput) {
  if (!Number.isInteger(input.minutes) || input.minutes < 1) return null;
  if (input.mode === "clock") return new Date(start.getTime() + input.minutes * 60_000);
  const open = minutesFromClock(input.workStart);
  const close = minutesFromClock(input.workEnd);
  if (!Number.isFinite(open) || !Number.isFinite(close) || close <= open || input.workingDays.length === 0) return null;
  const holidays = new Set(input.holidays);
  let cursor = start.getTime();
  let left = input.minutes;
  for (let guard = 0; guard < 400 && left > 0; guard += 1) {
    const parts = zonedParts(new Date(cursor), input.timeZone);
    const date = `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
    const weekday = weekdayFromDateString(date);
    const holiday = input.excludeHolidays && holidays.has(date);
    const working = !holiday && input.workingDays.includes(weekday);
    const minute = parts.hour * 60 + parts.minute;
    if (!working || minute >= close) {
      const next = addDays(date, 1);
      cursor = stamp(next, input.workStart, input.timeZone);
      continue;
    }
    if (minute < open) {
      cursor = stamp(date, input.workStart, input.timeZone);
      continue;
    }
    const available = close - minute;
    const take = Math.min(left, available);
    left -= take;
    cursor += take * 60_000;
    if (left === 0) return new Date(cursor);
  }
  return null;
}

export function slaClock(now: Date, deadline: string | null, pausedMs: number, pauseStartedAt: string | null) {
  if (!deadline) return { state: "not_configured" as const, remainingMs: null, effectiveDeadline: null };
  const end = Date.parse(deadline);
  if (!Number.isFinite(end)) return { state: "not_configured" as const, remainingMs: null, effectiveDeadline: null };
  const openPause = pauseStartedAt ? Math.max(0, now.getTime() - Date.parse(pauseStartedAt)) : 0;
  const effective = end + Math.max(0, pausedMs) + (Number.isFinite(openPause) ? openPause : 0);
  const remainingMs = effective - now.getTime();
  return { state: remainingMs < 0 ? "breached" as const : "within" as const, remainingMs, effectiveDeadline: new Date(effective).toISOString() };
}

export function isApproaching(remainingMs: number | null, approachMinutes: number | null) {
  if (remainingMs === null || approachMinutes === null || approachMinutes < 1) return false;
  return remainingMs >= 0 && remainingMs <= approachMinutes * 60_000;
}
