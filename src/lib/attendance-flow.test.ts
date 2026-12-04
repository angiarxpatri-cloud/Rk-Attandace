import { describe, expect, it } from "vitest";
import { lateMinutesFor, punchAttendanceDate, resolveAttendance, workedMinutes } from "@/lib/attendance-calc";
import { facePresenceResult, normalizeDeviceKey, punchAlreadyRecorded } from "@/lib/kiosk-flow";
import type { Shift } from "@/types";

const shift = {
  startTime: "09:00",
  endTime: "18:00",
  breakMinutes: 60,
  graceMinutes: 10,
} as Shift;

describe("kiosk attendance rules", () => {
  it("keeps an open overnight punch on the previous date, including month and year boundaries", () => {
    const open = { overnight: true, todayHasCheckIn: false, yesterdayStillOpen: true };
    expect(punchAttendanceDate({ ...open, today: "2026-12-01", yesterday: "2026-11-30" })).toBe("2026-11-30");
    expect(punchAttendanceDate({ ...open, today: "2027-01-01", yesterday: "2026-12-31" })).toBe("2026-12-31");
    expect(punchAttendanceDate({ ...open, overnight: false, today: "2026-12-01", yesterday: "2026-11-30" })).toBe("2026-12-01");
    expect(punchAttendanceDate({ ...open, todayHasCheckIn: true, today: "2026-12-01", yesterday: "2026-11-30" })).toBe("2026-12-01");
  });

  it("counts late minutes only after the grace minute", () => {
    expect(lateMinutesFor(new Date("2026-11-30T03:40:00.000Z"), shift, "Asia/Kolkata")).toBe(0);
    expect(lateMinutesFor(new Date("2026-11-30T03:41:00.000Z"), shift, "Asia/Kolkata")).toBe(1);
  });

  it("keeps an overnight checkout duration positive and refuses a reversed clock", () => {
    const night = { ...shift, startTime: "22:00", endTime: "06:00", breakMinutes: 30 };
    const checkIn = new Date("2026-12-31T16:30:00.000Z");
    const checkOut = new Date("2027-01-01T00:30:00.000Z");
    const result = resolveAttendance({ shift: night, checkIn, checkOut, timeZone: "Asia/Kolkata", fullDayMinMinutes: 420, halfDayMinMinutes: 240, onWeeklyOff: false });
    expect(workedMinutes(checkIn, checkOut, 30)).toBe(450);
    expect(result.workMinutes).toBe(450);
    expect(result.lateMinutes).toBe(0);
    expect(workedMinutes(checkOut, checkIn, 30)).toBe(0);
  });

  it("does not skip a required face-in-frame check when the browser has no detector", () => {
    expect(facePresenceResult({ required: false, detectorAvailable: false, faceCount: null }).accept).toBe(true);
    expect(facePresenceResult({ required: true, detectorAvailable: false, faceCount: null }).accept).toBe(false);
    expect(facePresenceResult({ required: true, detectorAvailable: true, faceCount: 0 }).accept).toBe(false);
    expect(facePresenceResult({ required: true, detectorAvailable: true, faceCount: null }).accept).toBe(false);
    expect(facePresenceResult({ required: true, detectorAvailable: true, faceCount: 1 }).accept).toBe(true);
  });

  it("treats a lost response as saved only after the server moves past that action", () => {
    expect(punchAlreadyRecorded("check_in", "check_out")).toBe(true);
    expect(punchAlreadyRecorded("check_in", "check_in")).toBe(false);
    expect(punchAlreadyRecorded("check_out", "completed")).toBe(true);
    expect(punchAlreadyRecorded("check_out", "check_out")).toBe(false);
  });

  it("reads a kiosk key from the whole copied line", () => {
    const key = "kiosk_abcdefghijklmnopqrstuvwxyz12";
    expect(normalizeDeviceKey(`Device key, shown once: ${key}`)).toBe(key);
    expect(normalizeDeviceKey(`  ${key}  `)).toBe(key);
  });
});
