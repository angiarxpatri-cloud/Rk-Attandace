import type { CompanySettings } from "@/types";

export function defaultSettings(companyName = "RK Life Care Inc", timezone = "Asia/Kolkata"): CompanySettings {
  return {
    companyName,
    legalName: "RK LIFE CARE INC",
    logoURL: "/brand/rk-logo.png",
    address: "",
    phone: "",
    email: "",
    website: "",
    country: "India",
    state: "",
    city: "",
    registrationNumber: "",
    logoPath: "",
    timezone,
    dayBoundary: "00:00",
    leaveYearStart: "01-01",
    employeeCanCancelApproved: true,
    carryForwardDefault: 0,
    overtimeAfterMinutes: 0,
    sessionTimeoutHours: 120,
    passwordMinLength: 8,
    workingDays: [1, 2, 3, 4, 5, 6],
    officeStart: "09:00",
    officeEnd: "18:00",
    graceMinutes: 10,
    halfDayMinMinutes: 240,
    fullDayMinMinutes: 420,
    leavePolicy: { casual: 8, sick: 8, earned: 12, unpaid: 0 },
    employeeIdPrefix: "EMP",
    attendanceDevice: {
      allowKiosk: true,
      requireSelfie: true,
      requireFacePresence: false,
      manualVerificationFallback: true,
      evidenceRetentionDays: 180,
      kioskIdleSeconds: 60,
    },
  };
}

export const DEFAULT_DEPARTMENTS = [
  ["Production", "PROD", "Manufacturing and packing floor"],
  ["Quality Assurance", "QA", "Batch release and compliance"],
  ["Quality Control", "QC", "Laboratory testing"],
  ["Warehouse", "WH", "Stores and dispatch"],
  ["Engineering", "ENG", "Utilities and maintenance"],
  ["Human Resources", "HR", "People operations"],
] as const;

export const DEFAULT_DESIGNATIONS = [
  ["Operator", "L1"],
  ["Chemist", "L2"],
  ["Executive", "L2"],
  ["Officer", "L3"],
  ["Supervisor", "L3"],
  ["Manager", "L4"],
] as const;

export const DEFAULT_SHIFTS = [
  { name: "Morning Shift", code: "MORNING", startTime: "06:00", endTime: "14:00", graceMinutes: 10, breakMinutes: 30, weeklyOff: [0] },
  { name: "General Shift", code: "GENERAL", startTime: "09:00", endTime: "18:00", graceMinutes: 10, breakMinutes: 60, weeklyOff: [0] },
  { name: "Night Shift", code: "NIGHT", startTime: "22:00", endTime: "06:00", graceMinutes: 10, breakMinutes: 30, weeklyOff: [0] },
] as const;
