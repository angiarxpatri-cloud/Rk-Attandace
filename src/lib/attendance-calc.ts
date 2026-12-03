import type { AttendanceStatus, Shift } from "@/types";
import { minutesFromClock, weekdayFromDateString, zonedParts } from "@/lib/time";

export function scheduledMinutes(shift: Pick<Shift, "startTime" | "endTime" | "breakMinutes">) {
  const start = minutesFromClock(shift.startTime);
  let end = minutesFromClock(shift.endTime);
  if (end <= start) end += 24 * 60;
  return Math.max(0, end - start - shift.breakMinutes);
}

export function isWeeklyOff(date: string, weeklyOff: number[]) {
  return weeklyOff.includes(weekdayFromDateString(date));
}

/** An open overnight shift stays on yesterday. A new check-in uses today. */
export function punchAttendanceDate(input: {
  today: string;
  yesterday: string;
  overnight: boolean;
  todayHasCheckIn: boolean;
  yesterdayStillOpen: boolean;
}) {
  if (input.todayHasCheckIn) return input.today;
  if (input.overnight && input.yesterdayStillOpen) return input.yesterday;
  return input.today;
}

export function lateMinutesFor(checkIn: Date, shift: Pick<Shift, "startTime" | "graceMinutes">, timeZone: string) {
  const parts = zonedParts(checkIn, timeZone);
  let arrived = parts.hour * 60 + parts.minute;
  const start = minutesFromClock(shift.startTime);
  if (start >= 18 * 60 && arrived < 12 * 60) arrived += 24 * 60;
  return Math.max(0, arrived - (start + shift.graceMinutes));
}

export function earlyMinutesFor(checkOut: Date, shift: Pick<Shift, "startTime" | "endTime" | "graceMinutes">, timeZone: string) {
  const parts = zonedParts(checkOut, timeZone);
  const left = parts.hour * 60 + parts.minute;
  const start = minutesFromClock(shift.startTime);
  const end = minutesFromClock(shift.endTime);
  const threshold = end <= start ? end + 24 * 60 : end;
  const departed = end <= start && left < start ? left + 24 * 60 : left;
  return Math.max(0, threshold - shift.graceMinutes - departed);
}

export function workedMinutes(checkIn: Date, checkOut: Date, breakMinutes: number) {
  const diff = Math.round((checkOut.getTime() - checkIn.getTime()) / 60000);
  return Math.max(0, diff - Math.max(0, breakMinutes));
}

export function resolveAttendance(input: {
  shift: Shift;
  checkIn: Date;
  checkOut: Date | null;
  timeZone: string;
  fullDayMinMinutes: number;
  halfDayMinMinutes: number;
  onWeeklyOff: boolean;
  overtimeAfterMinutes?: number;
}) {
  const scheduled = scheduledMinutes(input.shift);
  const late = input.onWeeklyOff ? 0 : lateMinutesFor(input.checkIn, input.shift, input.timeZone);
  const early = input.onWeeklyOff || !input.checkOut ? 0 : earlyMinutesFor(input.checkOut, input.shift, input.timeZone);
  const work = input.checkOut ? workedMinutes(input.checkIn, input.checkOut, input.shift.breakMinutes) : null;
  const fullMin = Math.min(input.fullDayMinMinutes, Math.max(60, Math.round(scheduled * 0.85)));
  const halfMin = Math.min(input.halfDayMinMinutes, Math.max(30, Math.round(scheduled * 0.5)));

  let status: AttendanceStatus = "present";
  if (!input.onWeeklyOff && work != null && work < halfMin) status = "absent";
  else if (!input.onWeeklyOff && work != null && work < fullMin) status = "half_day";
  else if (!input.onWeeklyOff && late > 0) status = "late";

  const configured = Number(input.overtimeAfterMinutes);
  const overtimeBase = Number.isFinite(configured) && configured > 0 ? configured : scheduled;
  const overtime = input.onWeeklyOff
    ? (work ?? 0)
    : work == null
      ? 0
      : Math.max(0, work - overtimeBase);

  return {
    status,
    lateMinutes: late,
    earlyMinutes: early,
    workMinutes: work,
    overtimeMinutes: overtime,
    openSession: input.checkOut == null,
    halfMin,
    fullMin,
  };
}
