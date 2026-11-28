import type { AttendanceStatus, Shift } from "@/types";
import { minutesFromClock, weekdayFromDateString, zonedParts } from "@/lib/time";

export function scheduledMinutes(shift: Pick<Shift, "startTime" | "endTime" | "breakMinutes">) {
  let start = minutesFromClock(shift.startTime);
  let end = minutesFromClock(shift.endTime);
  if (end <= start) end += 24 * 60;
  return Math.max(0, end - start - shift.breakMinutes);
}

export function isWeeklyOff(date: string, weeklyOff: number[]) {
  return weeklyOff.includes(weekdayFromDateString(date));
}

export function lateMinutesFor(checkIn: Date, shift: Pick<Shift, "startTime" | "graceMinutes">, timeZone: string) {
  const parts = zonedParts(checkIn, timeZone);
  let arrived = parts.hour * 60 + parts.minute;
  const start = minutesFromClock(shift.startTime);
  if (start >= 18 * 60 && arrived < 12 * 60) arrived += 24 * 60;
  return Math.max(0, arrived - (start + shift.graceMinutes));
}

export function workedMinutes(checkIn: Date, checkOut: Date, breakMinutes: number) {
  const diff = Math.round((checkOut.getTime() - checkIn.getTime()) / 60000);
  return Math.max(0, diff - breakMinutes);
}

export function resolveAttendance(input: {
  shift: Shift;
  checkIn: Date;
  checkOut: Date | null;
  timeZone: string;
  fullDayMinMinutes: number;
  halfDayMinMinutes: number;
  onWeeklyOff: boolean;
}) {
  const scheduled = scheduledMinutes(input.shift);
  const late = input.onWeeklyOff ? 0 : lateMinutesFor(input.checkIn, input.shift, input.timeZone);
  const work = input.checkOut ? workedMinutes(input.checkIn, input.checkOut, input.shift.breakMinutes) : null;
  const fullMin = Math.min(input.fullDayMinMinutes, Math.max(60, Math.round(scheduled * 0.85)));
  const halfMin = Math.min(input.halfDayMinMinutes, Math.max(30, Math.round(scheduled * 0.5)));

  let status: AttendanceStatus = "present";
  if (!input.onWeeklyOff && work != null && work < fullMin) status = "half_day";
  else if (!input.onWeeklyOff && late > 0) status = "late";

  const overtime = input.onWeeklyOff
    ? (work ?? 0)
    : work == null
      ? 0
      : Math.max(0, work - scheduled);

  return {
    status,
    lateMinutes: late,
    workMinutes: work,
    overtimeMinutes: overtime,
    openSession: input.checkOut == null,
    halfMin,
    fullMin,
  };
}
