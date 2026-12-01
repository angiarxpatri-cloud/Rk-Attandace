export const USER_ROLES = ["super_admin", "hr_admin", "employee", "kiosk"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const HR_ROLES: UserRole[] = ["super_admin", "hr_admin"];

export type Gender = "male" | "female" | "other";
export type EmploymentType = "full_time" | "part_time" | "contract" | "intern";
export type EmployeeStatus = "active" | "inactive" | "terminated";
export type LeaveType = "casual" | "sick" | "earned" | "unpaid";
export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled" | "info_requested";
export type AttendanceStatus =
  | "present"
  | "late"
  | "half_day"
  | "absent"
  | "on_leave"
  | "weekly_off"
  | "holiday"
  | "incomplete";
export type AttendanceSource = "kiosk" | "manual";

export type SessionUser = {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  employeeId: string | null;
  photoURL: string;
  active: boolean;
};

export type VerificationResult = {
  provider: string;
  identityMatched: boolean | null;
  livenessPassed: boolean | null;
  score: number | null;
  detail: string;
};

export type LeavePolicy = Record<LeaveType, number>;

export type CompanySettings = {
  companyName: string;
  legalName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  country: string;
  state: string;
  city: string;
  registrationNumber: string;
  logoURL: string;
  logoPath: string;
  timezone: string;
  dayBoundary: string;
  leaveYearStart: string;
  employeeCanCancelApproved: boolean;
  carryForwardDefault: number;
  overtimeAfterMinutes: number;
  sessionTimeoutHours: number;
  passwordMinLength: number;
  workingDays: number[];
  officeStart: string;
  officeEnd: string;
  graceMinutes: number;
  halfDayMinMinutes: number;
  fullDayMinMinutes: number;
  leavePolicy: LeavePolicy;
  employeeIdPrefix: string;
  attendanceDevice: {
    allowKiosk: boolean;
    requireSelfie: boolean;
    requireFacePresence: boolean;
    manualVerificationFallback: boolean;
    evidenceRetentionDays: number;
    kioskIdleSeconds: number;
  };
  updatedAt?: string | null;
};

export type VerificationInfo = {
  provider: string;
  configured: boolean;
  detail: string;
};

export type Department = {
  id: string;
  name: string;
  code: string;
  description: string;
  headEmployeeId: string;
  headName?: string;
  employeeCount?: number;
  active: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type Designation = {
  id: string;
  name: string;
  level: string;
  departmentId: string;
  active: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type Shift = {
  id: string;
  name: string;
  code: string;
  startTime: string;
  endTime: string;
  graceMinutes: number;
  breakMinutes: number;
  weeklyOff: number[];
  workingDays: number[];
  overtimeEligible: boolean;
  active: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type Employee = {
  id: string;
  employeeCode: string;
  fullName: string;
  nameLower: string;
  email: string;
  mobile: string;
  gender: Gender;
  dateOfBirth: string;
  address: string;
  departmentId: string;
  designationId: string;
  joiningDate: string;
  employmentType: EmploymentType;
  shiftId: string;
  photoURL: string;
  photoPath: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  bloodGroup: string;
  personalEmail: string;
  permanentAddress: string;
  reportingManagerId: string;
  reportingManagerName?: string;
  employeeCategory: string;
  workLocation: string;
  probationMonths: number;
  loginEnabled: boolean;
  status: EmployeeStatus;
  authUid: string | null;
  weeklyOff: number[];
  createdAt?: string | null;
  updatedAt?: string | null;
  departmentName?: string;
  designationName?: string;
  shiftName?: string;
};

export type EmployeeDocument = {
  id: string;
  employeeId: string;
  name: string;
  kind: "resume" | "aadhaar" | "pan" | "education" | "experience" | "other";
  path: string;
  contentType: string;
  size: number;
  uploadedByName?: string;
  createdAt?: string | null;
};

export type LeaveBucket = { allocated: number; used: number };

export type LeaveBalance = {
  employeeId: string;
  year: number;
  casual: LeaveBucket;
  sick: LeaveBucket;
  earned: LeaveBucket;
  unpaid: LeaveBucket;
  extra: Record<string, LeaveBucket>;
  updatedAt?: string | null;
};

export type LeaveApplication = {
  id: string;
  employeeId: string;
  authUid: string | null;
  employeeName: string;
  employeeCode: string;
  departmentId: string;
  type: string;
  startDate: string;
  endDate: string;
  days: number;
  halfDay: boolean;
  halfSession: "full" | "first" | "second";
  deductsBalance: boolean;
  history: { action: string; byName: string; note: string; at: string }[];
  reason: string;
  attachmentName: string;
  status: LeaveStatus;
  reviewerId: string;
  reviewerName: string;
  reviewerNote: string;
  reviewedAt: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type AttendanceCorrection = {
  by: string;
  byName: string;
  reason: string;
  at: string;
};

export type EvidenceStatus = "none" | "unverified" | "face_verified" | "hr_verified";

export type AttendanceRecord = {
  id: string;
  employeeId: string;
  authUid: string | null;
  employeeCode: string;
  employeeName: string;
  departmentId: string;
  departmentName?: string;
  shiftId: string;
  date: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  checkInPhotoURL: string;
  checkOutPhotoURL: string;
  checkInEvidence: boolean;
  checkOutEvidence: boolean;
  checkInVerificationStatus: EvidenceStatus;
  checkOutVerificationStatus: EvidenceStatus;
  status: AttendanceStatus;
  lateMinutes: number;
  earlyMinutes: number;
  workMinutes: number | null;
  overtimeMinutes: number;
  openSession: boolean;
  onWeeklyOff: boolean;
  source: AttendanceSource;
  statusOverride: boolean;
  verification: VerificationResult;
  correction: AttendanceCorrection | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  photoURL?: string;
};

export type Announcement = {
  id: string;
  title: string;
  body: string;
  audience: "all" | "department" | "employees";
  departmentId: string;
  employeeIds: string[];
  category: string;
  priority: "low" | "normal" | "high";
  status: "draft" | "scheduled" | "published" | "archived";
  publishAt: string;
  expiresAt: string;
  pinned: boolean;
  active: boolean;
  authorId: string;
  authorName: string;
  coverPath: string;
  attachmentPath: string;
  attachmentName: string;
  read?: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type AppNotification = {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: string;
  href: string;
  read: boolean;
  createdAt?: string | null;
};

export type AuditChange = {
  field: string;
  before: string | number | boolean | null;
  after: string | number | boolean | null;
};

export type AuditLog = {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  module: string;
  entity: string;
  entityId: string;
  summary: string;
  reason: string;
  result: "success" | "failure";
  changes: AuditChange[];
  createdAt?: string | null;
};

export type KioskDevice = {
  id: string;
  name: string;
  location: string;
  active: boolean;
  lastSeenAt: string | null;
  lastEvent?: string;
  activity?: { at: string; employeeCode: string; action: string }[];
  createdAt?: string | null;
};

export type DirectoryUser = {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  employeeId: string | null;
  departmentId?: string;
  active: boolean;
  photoURL: string;
  createdAt?: string | null;
  lastLoginAt?: string | null;
};

export type ReportTable = {
  title: string;
  filename: string;
  columns: string[];
  rows: (string | number)[][];
  truncated: boolean;
};
