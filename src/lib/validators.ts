import { z } from "zod";

const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.");
const timeField = z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM.");
const weekdays = z.array(z.number().int().min(0).max(6));

export const loginSchema = z.object({
  email: z.email("Enter a valid work email."),
  password: z.string().min(6, "Password must be at least 6 characters."),
});

export const bootstrapSchema = z.object({
  secret: z.string().min(8, "Setup secret is required."),
  fullName: z.string().trim().min(2).max(120),
  email: z.email("Enter a valid email."),
  password: z.string().min(8, "Use at least 8 characters."),
  companyName: z.string().trim().min(2).max(120),
});

export const employeeSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.email("Enter a valid email."),
  mobile: z.string().trim().min(8).max(20),
  gender: z.enum(["male", "female", "other"]),
  dateOfBirth: dateField,
  address: z.string().trim().min(3).max(300),
  departmentId: z.string().min(1, "Choose a department."),
  designationId: z.string().min(1, "Choose a designation."),
  joiningDate: dateField,
  employmentType: z.enum(["full_time", "part_time", "contract", "intern"]),
  shiftId: z.string().min(1, "Choose a shift."),
  emergencyContactName: z.string().trim().min(2).max(120),
  emergencyContactPhone: z.string().trim().min(8).max(20),
  weeklyOff: weekdays.max(6),
  status: z.enum(["active", "inactive", "terminated"]).optional(),
  bloodGroup: z.string().trim().max(8).optional().default(""),
  personalEmail: z.union([z.literal(""), z.email("Enter a valid personal email.")]).optional().default(""),
  permanentAddress: z.string().trim().max(300).optional().default(""),
  reportingManagerId: z.string().optional().default(""),
  employeeCategory: z.string().trim().max(40).optional().default(""),
  workLocation: z.string().trim().max(80).optional().default(""),
  probationMonths: z.number().int().min(0).max(24).optional().default(0),
  loginEnabled: z.boolean().optional().default(true),
});

export const employeePatchSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.email("Enter a valid email.").optional(),
  mobile: z.string().trim().min(8).max(20).optional(),
  gender: z.enum(["male", "female", "other"]).optional(),
  dateOfBirth: dateField.optional(),
  address: z.string().trim().min(3).max(300).optional(),
  departmentId: z.string().min(1).optional(),
  designationId: z.string().min(1).optional(),
  joiningDate: dateField.optional(),
  employmentType: z.enum(["full_time", "part_time", "contract", "intern"]).optional(),
  shiftId: z.string().min(1).optional(),
  emergencyContactName: z.string().trim().min(2).max(120).optional(),
  emergencyContactPhone: z.string().trim().min(8).max(20).optional(),
  weeklyOff: weekdays.max(6).optional(),
  status: z.enum(["active", "inactive", "terminated"]).optional(),
  bloodGroup: z.string().trim().max(8).optional(),
  personalEmail: z.union([z.literal(""), z.email("Enter a valid personal email.")]).optional(),
  permanentAddress: z.string().trim().max(300).optional(),
  reportingManagerId: z.string().optional(),
  employeeCategory: z.string().trim().max(40).optional(),
  workLocation: z.string().trim().max(80).optional(),
  probationMonths: z.number().int().min(0).max(24).optional(),
  loginEnabled: z.boolean().optional(),
});

export const departmentSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(12),
  description: z.string().trim().max(300).optional().default(""),
  headEmployeeId: z.string().optional().default(""),
  active: z.boolean().optional().default(true),
});

export const departmentPatchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  code: z.string().trim().min(2).max(12).optional(),
  description: z.string().trim().max(300).optional(),
  headEmployeeId: z.string().optional(),
  active: z.boolean().optional(),
});

export const designationSchema = z.object({
  name: z.string().trim().min(2).max(80),
  level: z.string().trim().max(40).optional().default(""),
  departmentId: z.string().optional().default(""),
  active: z.boolean().optional().default(true),
});

export const designationPatchSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  level: z.string().trim().max(40).optional(),
  departmentId: z.string().optional(),
  active: z.boolean().optional(),
});

export const shiftSchema = z.object({
  name: z.string().trim().min(2).max(60),
  code: z.string().trim().min(2).max(12),
  startTime: timeField,
  endTime: timeField,
  graceMinutes: z.number().int().min(0).max(120),
  breakMinutes: z.number().int().min(0).max(180),
  weeklyOff: weekdays,
  workingDays: weekdays.optional(),
  overtimeEligible: z.boolean().optional(),
  active: z.boolean(),
});

export const assignShiftSchema = z.object({
  employeeIds: z.array(z.string().min(1)).default([]),
  departmentId: z.string().optional().default(""),
  effectiveDate: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/).optional().default(""),
}).refine((value) => value.employeeIds.length > 0 || Boolean(value.departmentId), {
  message: "Select at least one employee or a department.",
});

export const leaveSchema = z.object({
  type: z.string().trim().min(2).max(40),
  startDate: dateField,
  endDate: dateField,
  reason: z.string().trim().min(3).max(500),
  employeeId: z.string().optional(),
  halfDay: z.boolean().optional().default(false),
  halfSession: z.enum(["full", "first", "second"]).optional().default("full"),
});

export const leaveDecisionSchema = z.object({
  status: z.enum(["approved", "rejected", "cancelled", "info_requested"]),
  reviewerNote: z.string().trim().max(300).optional().default(""),
});

export const leaveTypeSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(80),
  active: z.boolean(),
  paid: z.boolean(),
  annualAllowance: z.number().min(0).max(366),
  accrual: z.enum(["none", "monthly", "yearly"]),
  carryForwardLimit: z.number().min(0).max(366),
  maxConsecutiveDays: z.number().int().min(1).max(366),
  documentRequired: z.boolean(),
  halfDayAllowed: z.boolean(),
  departmentIds: z.array(z.string()).default([]),
  employmentTypes: z.array(z.enum(["full_time", "part_time", "contract", "intern"])).default([]),
  minTenureMonths: z.number().int().min(0).max(240),
});

export const balanceAdjustSchema = z.object({
  employeeId: z.string().min(1),
  type: z.string().trim().min(2).max(40),
  allocated: z.number().min(0).max(366),
  reason: z.string().trim().min(3).max(300),
});

export const holidaySchema = z.object({
  date: dateField,
  name: z.string().trim().min(2).max(80),
  scope: z.enum(["all", "department"]).optional().default("all"),
  departmentId: z.string().optional().default(""),
  recurring: z.boolean().optional().default(false),
});

export const correctionSchema = z.object({
  employeeId: z.string().min(1),
  date: dateField,
  checkIn: z.string().regex(/^$|^\d{2}:\d{2}$/),
  checkOut: z.string().regex(/^$|^\d{2}:\d{2}$/),
  reason: z.string().trim().min(3).max(300),
  note: z.string().trim().max(500).optional().default(""),
  status: z.enum(["present", "late", "half_day", "absent", "on_leave", "weekly_off", "holiday", "incomplete"]).optional(),
});

const announcementCategories = ["general", "hr", "holiday", "policy", "important", "it", "training"] as const;

export const announcementBaseSchema = z.object({
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(3).max(4000),
  audience: z.enum(["all", "department", "employees"]),
  departmentId: z.string().optional().default(""),
  employeeIds: z.array(z.string()).optional().default([]),
  pinned: z.boolean(),
  category: z.enum(announcementCategories).optional().default("general"),
  priority: z.enum(["low", "normal", "high"]).optional().default("normal"),
  status: z.enum(["draft", "scheduled", "published"]).optional().default("published"),
  publishAt: z.string().optional().default(""),
  expiresAt: z.string().optional().default(""),
});

export const announcementSchema = announcementBaseSchema.refine((value) => value.audience !== "department" || Boolean(value.departmentId), {
  message: "Choose a department for this announcement.",
  path: ["departmentId"],
}).refine((value) => value.audience !== "employees" || value.employeeIds.length > 0, {
  message: "Choose at least one employee.",
  path: ["employeeIds"],
}).refine((value) => value.status !== "scheduled" || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value.publishAt), {
  message: "Choose a publish date and time.",
  path: ["publishAt"],
});

export const announcementPatchSchema = z.object({
  title: z.string().trim().min(3).max(140).optional(),
  body: z.string().trim().min(3).max(4000).optional(),
  audience: z.enum(["all", "department", "employees"]).optional(),
  departmentId: z.string().optional(),
  employeeIds: z.array(z.string()).optional(),
  pinned: z.boolean().optional(),
  active: z.boolean().optional(),
  category: z.enum(announcementCategories).optional(),
  priority: z.enum(["low", "normal", "high"]).optional(),
  status: z.enum(["draft", "scheduled", "published", "archived"]).optional(),
  publishAt: z.string().optional(),
  expiresAt: z.string().optional(),
}).refine((value) => value.audience !== "department" || Boolean(value.departmentId), {
  message: "Choose a department for this announcement.",
  path: ["departmentId"],
});

export const notificationSendSchema = z.object({
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(3).max(500),
  href: z.string().trim().max(160).optional().default("/employee/notifications"),
  employeeIds: z.array(z.string()).optional().default([]),
  departmentId: z.string().optional().default(""),
  everyone: z.boolean().optional().default(false),
}).refine((value) => value.everyone || Boolean(value.departmentId) || value.employeeIds.length > 0, {
  message: "Choose who should receive this message.",
});

export const settingsSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  legalName: z.string().trim().max(160).optional().default(""),
  address: z.string().trim().max(300).optional().default(""),
  phone: z.string().trim().max(30).optional().default(""),
  email: z.union([z.literal(""), z.email("Enter a valid email.")]),
  website: z.string().trim().max(160).optional().default(""),
  country: z.string().trim().max(80).optional().default(""),
  state: z.string().trim().max(80).optional().default(""),
  city: z.string().trim().max(80).optional().default(""),
  registrationNumber: z.string().trim().max(80).optional().default(""),
  timezone: z.string().trim().min(1),
  dayBoundary: timeField.optional().default("00:00"),
  leaveYearStart: z.string().regex(/^\d{2}-\d{2}$/).optional().default("01-01"),
  employeeCanCancelApproved: z.boolean().optional().default(true),
  carryForwardDefault: z.number().int().min(0).max(365).optional().default(0),
  overtimeAfterMinutes: z.number().int().min(0).max(960).optional().default(0),
  sessionTimeoutHours: z.number().int().min(1).max(336).optional().default(120),
  passwordMinLength: z.number().int().min(8).max(64).optional().default(8),
  workingDays: weekdays.min(1, "Choose at least one working day."),
  officeStart: timeField,
  officeEnd: timeField,
  graceMinutes: z.number().int().min(0).max(120),
  halfDayMinMinutes: z.number().int().min(30).max(720),
  fullDayMinMinutes: z.number().int().min(60).max(960),
  employeeIdPrefix: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9]{1,7}$/, "Use 2–8 letters or numbers, starting with a letter.").default("EMP"),
  leavePolicy: z.object({
    casual: z.number().int().min(0).max(365),
    sick: z.number().int().min(0).max(365),
    earned: z.number().int().min(0).max(365),
    unpaid: z.number().int().min(0).max(365),
  }),
  attendanceDevice: z.object({
    allowKiosk: z.boolean(),
    requireSelfie: z.boolean(),
    requireFacePresence: z.boolean(),
    manualVerificationFallback: z.boolean(),
    evidenceRetentionDays: z.number().int().min(0).max(3650),
    kioskIdleSeconds: z.number().int().min(15).max(180).optional().default(60),
  }),
}).refine((value) => value.halfDayMinMinutes < value.fullDayMinMinutes, {
  message: "The half-day threshold must be lower than the full-day threshold.",
  path: ["halfDayMinMinutes"],
});

export const profileSchema = z.object({
  mobile: z.string().trim().min(8).max(20),
  address: z.string().trim().min(3).max(300),
  emergencyContactName: z.string().trim().min(2).max(120),
  emergencyContactPhone: z.string().trim().min(8).max(20),
  personalEmail: z.union([z.literal(""), z.email("Enter a valid personal email.")]).optional(),
  bloodGroup: z.string().trim().max(8).optional(),
  permanentAddress: z.string().trim().max(300).optional(),
});

export const ownPasswordSchema = z.object({
  currentPassword: z.string({ error: "Enter your current password." }).min(1, "Enter your current password.").max(128),
  newPassword: z.string({ error: "Enter a new password." }).min(8, "Use at least 8 characters.").max(64),
}).refine((value) => value.currentPassword !== value.newPassword, {
  message: "New password must be different from the current password.",
});

export const passwordSchema = z.object({
  password: z.string().min(8).max(64).optional(),
  generate: z.boolean().optional(),
}).refine((value) => Boolean(value.password) || value.generate === true, {
  message: "Provide a new password or generate one.",
});

export const staffAccountSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.email("Enter a valid email."),
  role: z.enum(["hr_admin", "kiosk"]),
});

export const userPatchSchema = z.object({
  role: z.enum(["super_admin", "hr_admin", "employee", "kiosk"]).optional(),
  active: z.boolean().optional(),
  displayName: z.string().trim().min(2).max(120).optional(),
  employeeId: z.string().nullable().optional(),
});

export const bulkEmployeeSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
  status: z.enum(["active", "inactive"]),
});

export const deviceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  location: z.string().trim().min(2).max(120),
});

export const kioskLookupSchema = z.object({
  employeeCode: z.string().trim().min(3).max(20),
  deviceKey: z.string().min(10).optional(),
});

export const kioskPunchSchema = kioskLookupSchema.extend({
  imageBase64: z.string().optional().default(""),
  expectedAction: z.enum(["check_in", "check_out"]),
  requestId: z.string().trim().min(8).max(80).optional().default(""),
});

export const notificationPatchSchema = z.object({
  ids: z.array(z.string()).optional(),
  all: z.boolean().optional(),
});

const salaryComponentSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(80),
  kind: z.enum(["earning", "deduction", "employer"]),
  method: z.enum(["fixed", "percent"]),
  value: z.number().min(0).max(100000000),
  percentOf: z.enum(["basic", "gross"]).optional().default("basic"),
  statutoryCode: z.string().trim().max(40).optional().default(""),
});

export const salaryStructureSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(20),
  active: z.boolean(),
  components: z.array(salaryComponentSchema).min(1).max(40),
});

export const salaryAssignSchema = z.object({
  employeeId: z.string().min(1),
  structureId: z.string().min(1),
  effectiveFrom: dateField,
  separationDate: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/).optional().default(""),
  bankName: z.string().trim().max(80).optional().default(""),
  bankLast4: z.string().trim().max(4).optional().default(""),
  ifsc: z.string().trim().max(20).optional().default(""),
  reason: z.string().trim().min(3).max(300),
});

export const payrollPolicySchema = z.object({
  basis: z.enum(["calendar", "fixed", "custom"]),
  fixedWorkingDays: z.number().int().min(1).max(31),
  customDivisor: z.number().int().min(1).max(31),
  countWeeklyOffAsPaid: z.boolean(),
  countHolidayAsPaid: z.boolean(),
  deductUnpaidLeave: z.boolean(),
  lateDeductionEnabled: z.boolean(),
  lateDeductionAmount: z.number().min(0),
  earlyDeductionEnabled: z.boolean(),
  earlyDeductionAmount: z.number().min(0),
  overtimeEnabled: z.boolean(),
  overtimeMultiplier: z.number().min(0).max(5),
  overtimeRequiresApproval: z.boolean(),
  payDay: z.number().int().min(1).max(28),
  currency: z.string().trim().min(3).max(8),
});

export const statutorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(40),
  effectiveFrom: dateField,
  employeeRate: z.number().min(0).max(100),
  employerRate: z.number().min(0).max(100),
  wageCeiling: z.number().min(0),
  appliesToAll: z.boolean(),
  active: z.boolean(),
});

export const payrollAdjustSchema = z.object({
  amount: z.number().positive().max(100000000),
  kind: z.enum(["earning", "deduction"]),
  reason: z.string().trim().min(3).max(300),
});

export const payrollPaySchema = z.object({
  date: dateField,
  reference: z.string().trim().min(2).max(80),
  method: z.string().trim().min(2).max(40),
  notes: z.string().trim().max(300).optional().default(""),
});

export type EmployeeInput = z.infer<typeof employeeSchema>;
export type SettingsInput = z.infer<typeof settingsSchema>;
export type LeaveInput = z.infer<typeof leaveSchema>;
export type ShiftInput = z.infer<typeof shiftSchema>;
export type DepartmentInput = z.infer<typeof departmentSchema>;
export type DesignationInput = z.infer<typeof designationSchema>;
export type AnnouncementInput = z.infer<typeof announcementBaseSchema>;
export type CorrectionInput = z.infer<typeof correctionSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
