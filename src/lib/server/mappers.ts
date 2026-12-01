import "server-only";
import type { AttendanceRecord, Department, Designation, Employee, EvidenceStatus, LeaveApplication, LeaveBalance, Shift } from "@/types";

export function iso(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && "toDate" in value && typeof (value as { toDate: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return null;
}

export function asDate(value: unknown): Date | null {
  const text = iso(value);
  return text ? new Date(text) : null;
}

function str(value: unknown, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function num(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function nums(value: unknown) {
  return Array.isArray(value) ? value.map(Number).filter((item) => Number.isInteger(item)) : [];
}

export function mapDepartment(id: string, data: Record<string, unknown>): Department {
  return {
    id,
    name: str(data.name),
    code: str(data.code),
    description: str(data.description),
    headEmployeeId: str(data.headEmployeeId),
    active: data.active !== false,
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
  };
}

export function mapDesignation(id: string, data: Record<string, unknown>): Designation {
  return {
    id,
    name: str(data.name),
    level: str(data.level),
    departmentId: str(data.departmentId),
    active: data.active !== false,
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
  };
}

export function mapShift(id: string, data: Record<string, unknown>): Shift {
  return {
    id,
    name: str(data.name),
    code: str(data.code),
    startTime: str(data.startTime, "09:00"),
    endTime: str(data.endTime, "18:00"),
    graceMinutes: num(data.graceMinutes, 10),
    breakMinutes: num(data.breakMinutes),
    weeklyOff: nums(data.weeklyOff),
    workingDays: nums(data.workingDays).length ? nums(data.workingDays) : [1, 2, 3, 4, 5, 6].filter((day) => !nums(data.weeklyOff).includes(day)),
    overtimeEligible: data.overtimeEligible === true,
    active: data.active !== false,
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
  };
}

export function mapEmployee(id: string, data: Record<string, unknown>): Employee {
  return {
    id,
    employeeCode: str(data.employeeCode),
    fullName: str(data.fullName),
    nameLower: str(data.nameLower),
    email: str(data.email || data.officialEmail),
    mobile: str(data.mobile || data.phone),
    gender: (str(data.gender, "other") as Employee["gender"]),
    dateOfBirth: str(data.dateOfBirth),
    address: str(data.address || data.currentAddress),
    departmentId: str(data.departmentId),
    designationId: str(data.designationId),
    joiningDate: str(data.joiningDate),
    employmentType: (str(data.employmentType, "full_time") as Employee["employmentType"]),
    shiftId: str(data.shiftId),
    photoURL: str(data.photoURL || data.profilePhoto),
    photoPath: str(data.photoPath),
    emergencyContactName: str(data.emergencyContactName),
    emergencyContactPhone: str(data.emergencyContactPhone),
    bloodGroup: str(data.bloodGroup),
    personalEmail: str(data.personalEmail),
    permanentAddress: str(data.permanentAddress),
    reportingManagerId: str(data.reportingManagerId),
    employeeCategory: str(data.employeeCategory),
    workLocation: str(data.workLocation),
    probationMonths: num(data.probationMonths),
    loginEnabled: data.loginEnabled !== false,
    status: (str(data.status || data.employmentStatus, "active") as Employee["status"]),
    authUid: data.authUid ? str(data.authUid) : data.uid ? str(data.uid) : null,
    weeklyOff: nums(data.weeklyOff),
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
  };
}

export function mapBalance(employeeId: string, data: Record<string, unknown> | undefined, year: number): LeaveBalance {
  const bucket = (key: string) => {
    const value = data?.[key];
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      return { allocated: num(record.allocated), used: num(record.used) };
    }
    return { allocated: 0, used: 0 };
  };
  return {
    employeeId,
    year: num(data?.year, year),
    casual: bucket("casual"),
    sick: bucket("sick"),
    earned: bucket("earned"),
    unpaid: bucket("unpaid"),
    extra: Object.fromEntries(Object.entries((data?.extra && typeof data.extra === "object" ? data.extra : {}) as Record<string, unknown>).map(([key, value]) => {
      const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
      return [key, { allocated: num(record.allocated), used: num(record.used) }];
    })),
    updatedAt: iso(data?.updatedAt),
  };
}

export function mapLeave(id: string, data: Record<string, unknown>): LeaveApplication {
  return {
    id,
    employeeId: str(data.employeeId),
    authUid: data.authUid ? str(data.authUid) : null,
    employeeName: str(data.employeeName),
    employeeCode: str(data.employeeCode),
    departmentId: str(data.departmentId),
    type: str(data.type, "casual"),
    startDate: str(data.startDate),
    endDate: str(data.endDate),
    days: num(data.days),
    halfDay: data.halfDay === true,
    halfSession: data.halfSession === "first" || data.halfSession === "second" ? data.halfSession : "full",
    deductsBalance: data.deductsBalance === true || (data.deductsBalance == null && str(data.type, "casual") !== "unpaid"),
    history: Array.isArray(data.history) ? data.history.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      return [{ action: str(row.action), byName: str(row.byName), note: str(row.note), at: str(row.at) }];
    }) : [],
    reason: str(data.reason),
    attachmentName: str(data.attachmentName),
    status: str(data.status, "pending") as LeaveApplication["status"],
    reviewerId: str(data.reviewerId),
    reviewerName: str(data.reviewerName),
    reviewerNote: str(data.reviewerNote),
    reviewedAt: iso(data.reviewedAt),
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
  };
}

const EVIDENCE_STATUSES: EvidenceStatus[] = ["none", "unverified", "face_verified", "hr_verified"];

function evidenceStatus(stored: unknown, verification: Record<string, unknown>, hasPhoto: boolean): EvidenceStatus {
  const value = str(stored);
  if (EVIDENCE_STATUSES.includes(value as EvidenceStatus)) return value as EvidenceStatus;
  if (verification.identityMatched === true && verification.livenessPassed === true) return "face_verified";
  if (hasPhoto) return "unverified";
  return "none";
}

export function mapAttendance(id: string, data: Record<string, unknown>): AttendanceRecord {
  const verification = (data.verification && typeof data.verification === "object"
    ? data.verification
    : {}) as Record<string, unknown>;
  const checkOutVerification = (data.checkOutVerification && typeof data.checkOutVerification === "object"
    ? data.checkOutVerification
    : {}) as Record<string, unknown>;
  const checkInEvidence = Boolean(str(data.checkInPhotoPath) || str(data.checkInPhotoURL));
  const checkOutEvidence = Boolean(str(data.checkOutPhotoPath) || str(data.checkOutPhotoURL));
  const correction = data.correction && typeof data.correction === "object"
    ? (data.correction as Record<string, unknown>)
    : null;
  return {
    id,
    employeeId: str(data.employeeId),
    authUid: data.authUid ? str(data.authUid) : null,
    employeeCode: str(data.employeeCode),
    employeeName: str(data.employeeName),
    departmentId: str(data.departmentId),
    shiftId: str(data.shiftId),
    date: str(data.date),
    checkInAt: iso(data.checkInAt),
    checkOutAt: iso(data.checkOutAt),
    checkInPhotoURL: str(data.checkInPhotoURL),
    checkOutPhotoURL: str(data.checkOutPhotoURL),
    checkInEvidence,
    checkOutEvidence,
    checkInVerificationStatus: evidenceStatus(data.checkInVerificationStatus, verification, checkInEvidence),
    checkOutVerificationStatus: evidenceStatus(data.checkOutVerificationStatus, checkOutVerification, checkOutEvidence),
    status: str(data.status, "present") as AttendanceRecord["status"],
    lateMinutes: num(data.lateMinutes),
    earlyMinutes: num(data.earlyMinutes),
    workMinutes: data.workMinutes == null ? null : num(data.workMinutes),
    overtimeMinutes: num(data.overtimeMinutes),
    openSession: data.openSession === true,
    onWeeklyOff: data.onWeeklyOff === true,
    source: str(data.source, "kiosk") as AttendanceRecord["source"],
    statusOverride: data.statusOverride === true,
    verification: {
      provider: str(verification.provider, "none"),
      identityMatched: typeof verification.identityMatched === "boolean" ? verification.identityMatched : null,
      livenessPassed: typeof verification.livenessPassed === "boolean" ? verification.livenessPassed : null,
      score: typeof verification.score === "number" ? verification.score : null,
      detail: str(verification.detail),
    },
    correction: correction
      ? {
          by: str(correction.by),
          byName: str(correction.byName),
          reason: str(correction.reason),
          at: iso(correction.at) ?? "",
        }
      : null,
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
  };
}
