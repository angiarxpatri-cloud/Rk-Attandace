import { z } from "zod";
import { isCalendarMonthDay } from "@/lib/time";

const dateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.");
const timeField = z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM.");
const weekdays = z.array(z.number().int().min(0).max(6));

export const loginSchema = z.object({
  email: z.email("Enter a valid work email."),
  // Existing accounts may predate the 8-character creation policy. Do not reject those passwords at sign-in.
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
  clientRequestId: z.string().trim().max(80).optional().default(""),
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

const plainText = (max: number, min = 0) => z.string().trim().min(min).max(max).refine((value) => !/[<>]/.test(value), "Remove angle brackets from this field.");

export const settingsSchema = z.object({
  companyName: plainText(120, 2),
  legalName: plainText(160),
  address: plainText(300),
  phone: z.string().trim().max(30).refine((value) => value === "" || /^[0-9+\-().\s]{8,30}$/.test(value), "Enter a valid phone number."),
  email: z.union([z.literal(""), z.email("Enter a valid email.")]),
  website: z.string().trim().max(160).refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, "Enter a website starting with http:// or https://."),
  country: plainText(80),
  state: plainText(80),
  city: plainText(80),
  registrationNumber: plainText(80),
  timezone: z.string().trim().min(1).max(80),
  dayBoundary: timeField,
  leaveYearStart: z.string().regex(/^\d{2}-\d{2}$/, "Use a month and day such as 01-01.").refine(isCalendarMonthDay, "That month and day is not on the calendar."),
  employeeCanCancelApproved: z.boolean(),
  carryForwardDefault: z.number().int().min(0).max(365),
  overtimeAfterMinutes: z.number().int().min(0).max(960),
  sessionTimeoutHours: z.number().int().min(1).max(336),
  passwordMinLength: z.number().int().min(8).max(64),
  workingDays: weekdays.min(1, "Choose at least one working day."),
  officeStart: timeField,
  officeEnd: timeField,
  graceMinutes: z.number().int().min(0).max(120),
  halfDayMinMinutes: z.number().int().min(30).max(720),
  fullDayMinMinutes: z.number().int().min(60).max(960),
  employeeIdPrefix: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9]{1,7}$/, "Use 2–8 letters or numbers, starting with a letter."),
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
    kioskIdleSeconds: z.number().int().min(15).max(180),
  }),
  expectedUpdatedAt: z.string().max(40).optional(),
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

const openingObject = z.object({
  title: z.string().trim().min(2).max(120),
  departmentId: z.string().min(1, "Choose a department."),
  designationId: z.string().min(1, "Choose a designation."),
  employmentType: z.enum(["full_time", "part_time", "contract", "internship", "temporary"]),
  location: z.string().trim().min(2).max(120),
  openings: z.number().int().min(1).max(500),
  experience: z.string().trim().min(1).max(80),
  qualification: z.string().trim().min(2).max(160),
  skills: z.array(z.string().trim().min(1).max(40)).min(1, "Add at least one skill.").max(30),
  description: z.string().trim().min(10).max(4000),
  responsibilities: z.string().trim().min(10).max(4000),
  salaryMin: z.number().min(0).max(100_000_000).nullable().optional().default(null),
  salaryMax: z.number().min(0).max(100_000_000).nullable().optional().default(null),
  deadline: z.union([z.literal(""), dateField]).optional().default(""),
  status: z.enum(["draft", "published", "on_hold", "closed", "archived"]).optional().default("draft"),
});
const salaryOrder = (value: { salaryMin?: number | null; salaryMax?: number | null }) => value.salaryMin == null || value.salaryMax == null || value.salaryMin <= value.salaryMax;

export const openingSchema = openingObject.refine(salaryOrder, { message: "The minimum salary cannot be above the maximum." });
export const openingPatchSchema = openingObject.partial().refine(salaryOrder, { message: "The minimum salary cannot be above the maximum." });

export const applicationTextSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.email("Enter a valid email address."),
  mobile: z.string().trim().regex(/^[0-9+\-()\s]{8,20}$/, "Enter a valid mobile number."),
  location: z.string().trim().min(2).max(120),
  totalExperience: z.string().trim().min(1).max(40),
  relevantExperience: z.string().trim().min(1).max(40),
  currentCtc: z.string().trim().max(40).optional().default(""),
  expectedCtc: z.string().trim().max(40).optional().default(""),
  noticePeriod: z.string().trim().min(1).max(40),
  currentEmployer: z.string().trim().max(120).optional().default(""),
  qualification: z.string().trim().min(2).max(160),
  skills: z.string().trim().min(1).max(400),
  coverLetter: z.string().trim().max(4000).optional().default(""),
  linkedin: z.union([z.literal(""), z.url("Enter a valid LinkedIn URL.")]).optional().default(""),
  portfolio: z.union([z.literal(""), z.url("Enter a valid portfolio URL.")]).optional().default(""),
  source: z.enum(["website", "linkedin", "referral", "job_portal", "walk_in", "email", "other"]).optional().default("website"),
});

export const candidatePatchSchema = z.object({
  assignedRecruiterId: z.string().optional(),
  note: z.string().trim().min(2).max(1000).optional(),
});

const interviewObject = z.object({
  applicationId: z.string().min(1),
  round: z.string().trim().min(1).max(40),
  type: z.enum(["telephonic", "video", "face_to_face", "technical", "hr", "managerial"]),
  date: dateField,
  startTime: timeField,
  endTime: timeField,
  interviewerIds: z.array(z.string().min(1)).min(1).max(8),
  meetingUrl: z.union([z.literal(""), z.url("Enter a valid meeting URL.")]).optional().default(""),
  location: z.string().trim().max(160).optional().default(""),
  instructions: z.string().trim().max(1000).optional().default(""),
  notes: z.string().trim().max(1000).optional().default(""),
});

export const interviewSchema = interviewObject.refine((value) => value.endTime > value.startTime, { message: "The interview must end after it starts." });
export const interviewPatchSchema = interviewObject.omit({ applicationId: true }).partial().extend({
  status: z.enum(["scheduled", "completed", "rescheduled", "cancelled", "no_show"]).optional(),
}).refine((value) => !value.startTime || !value.endTime || value.endTime > value.startTime, { message: "The interview must end after it starts." });

export const feedbackSchema = z.object({
  technical: z.number().int().min(1).max(5),
  communication: z.number().int().min(1).max(5),
  problemSolving: z.number().int().min(1).max(5),
  experience: z.number().int().min(1).max(5),
  suitability: z.number().int().min(1).max(5),
  overall: z.number().int().min(1).max(5),
  strengths: z.string().trim().min(2).max(1000),
  improvements: z.string().trim().min(2).max(1000),
  comments: z.string().trim().max(2000).optional().default(""),
  recommendation: z.enum(["strong_hire", "hire", "hold", "reject"]),
});

export const offerSchema = z.object({
  applicationId: z.string().min(1),
  ctc: z.number().positive().max(100_000_000),
  joiningDate: dateField,
  validUntil: dateField,
  notes: z.string().trim().max(1000).optional().default(""),
});

export const offerPatchSchema = z.object({
  ctc: z.number().positive().max(100_000_000).optional(),
  joiningDate: dateField.optional(),
  validUntil: dateField.optional(),
  notes: z.string().trim().max(1000).optional(),
  status: z.enum(["draft", "pending_approval", "approved", "released", "accepted", "declined", "expired", "withdrawn"]).optional(),
});

export const performancePolicySchema = z.object({
  ratings: z.array(z.object({
    score: z.number().min(0).max(100),
    label: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).optional().default(""),
  })).min(2).max(10),
  scoringMethod: z.enum(["unconfigured", "competency_average", "weighted_goals"]),
  weightageTotal: z.number().positive().max(10000).nullable(),
  shareHrComments: z.boolean(),
  allowSelfManagerReview: z.boolean(),
  sharePipWithEmployee: z.boolean(),
});

export const cycleSchema = z.object({
  name: z.string().trim().min(2).max(120),
  periodStart: dateField,
  periodEnd: dateField,
  selfDeadline: dateField,
  managerDeadline: dateField,
  hrDeadline: dateField,
  departmentIds: z.array(z.string()).max(100),
  employeeIds: z.array(z.string()).max(400),
  reviewType: z.enum(["monthly", "quarterly", "half_yearly", "annual", "probation", "custom"]),
});

export const cycleStatusSchema = z.object({ status: z.enum(["active", "paused", "completed", "archived"]) });

export const goalSchema = z.object({
  employeeId: z.string().min(1),
  cycleId: z.string().min(1),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(2).max(2000),
  category: z.enum(["productivity", "quality", "technical_skills", "communication", "leadership", "teamwork", "attendance_discipline", "other"]),
  measurementType: z.enum(["number", "percent", "boolean", "text"]),
  targetValue: z.string().trim().min(1).max(80),
  currentValue: z.string().trim().max(80).optional().default(""),
  weightage: z.number().min(0).max(1000),
  startDate: dateField,
  dueDate: dateField,
  progress: z.number().min(0).max(100),
  status: z.enum(["not_started", "in_progress", "completed", "on_hold", "cancelled"]),
});

export const goalProgressSchema = z.object({
  progress: z.number().min(0).max(100),
  currentValue: z.string().trim().max(80),
  status: z.enum(["not_started", "in_progress", "completed", "on_hold", "cancelled"]),
});

export const selfAssessmentSchema = z.object({
  achievements: z.string().trim().max(4000),
  goalSummary: z.string().trim().max(4000),
  strengths: z.string().trim().max(2000),
  improvementAreas: z.string().trim().max(2000),
  trainingNeeds: z.string().trim().max(2000),
  aspirations: z.string().trim().max(2000),
  employeeComments: z.string().trim().max(2000),
  submit: z.boolean(),
});

export const managerReviewSchema = z.object({
  communication: z.number().min(0).max(100),
  teamwork: z.number().min(0).max(100),
  technical: z.number().min(0).max(100),
  problemSolving: z.number().min(0).max(100),
  goalScores: z.array(z.object({ goalId: z.string().min(1), score: z.number().min(0).max(100) })).max(50),
  managerStrengths: z.string().trim().max(2000),
  managerImprovements: z.string().trim().max(2000),
  managerComments: z.string().trim().max(4000),
  developmentRecommendations: z.string().trim().max(2000),
  proposedRating: z.number().min(0).max(100),
  submit: z.boolean(),
});

export const hrActionSchema = z.object({
  action: z.enum(["return_self", "return_manager", "approve", "reject", "finalize", "correct"]),
  comments: z.string().trim().max(4000).optional().default(""),
  reason: z.string().trim().max(1000).optional().default(""),
  ratingScore: z.number().min(0).max(100).nullable().optional(),
});

export const reviewManagerSchema = z.object({ managerId: z.string().min(1) });

export const developmentPlanSchema = z.object({
  employeeId: z.string().min(1),
  cycleId: z.string().optional().default(""),
  planType: z.enum(["pip", "skill", "leadership", "career"]),
  objective: z.string().trim().min(2).max(2000),
  improvementAreas: z.string().trim().min(2).max(2000),
  actions: z.string().trim().min(2).max(2000),
  successCriteria: z.string().trim().min(2).max(2000),
  startDate: dateField,
  endDate: dateField,
  managerId: z.string().optional().default(""),
  progress: z.number().min(0).max(100),
  notes: z.string().trim().max(2000).optional().default(""),
  status: z.enum(["draft", "active", "under_review", "completed", "closed"]),
});

export const trainingRecommendationSchema = z.object({
  employeeId: z.string().min(1),
  cycleId: z.string().optional().default(""),
  planId: z.string().optional().default(""),
  skillGap: z.string().trim().min(2).max(500),
  recommendation: z.string().trim().min(2).max(1000),
  source: z.enum(["review", "plan", "career"]),
});

export const appraisalProposalSchema = z.object({
  reviewId: z.string().min(1),
  proposedPercent: z.number().min(0).max(1000).nullable(),
  proposedStructureId: z.string().min(1),
  effectiveFrom: dateField,
  note: z.string().trim().max(500).optional().default(""),
  status: z.enum(["draft", "pending_approval", "approved", "rejected"]),
});

const optionalDate = z.union([z.literal(""), dateField]).optional().default("");

export const assetCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(160).optional().default(""),
  status: z.enum(["active", "inactive"]).optional().default("active"),
});

export const assetSchema = z.object({
  name: z.string().trim().min(2).max(120),
  categoryId: z.string().min(1, "Choose a category."),
  assetType: z.string().trim().max(80).optional().default(""),
  brand: z.string().trim().max(80).optional().default(""),
  model: z.string().trim().max(80).optional().default(""),
  serialNumber: z.string().trim().max(80).optional().default(""),
  manufacturer: z.string().trim().max(80).optional().default(""),
  purchaseDate: optionalDate,
  purchaseCost: z.number().min(0).max(100_000_000).nullable().optional().default(null),
  vendorId: z.string().optional().default(""),
  invoiceNumber: z.string().trim().max(80).optional().default(""),
  warrantyStart: optionalDate,
  warrantyExpiry: optionalDate,
  warrantyProvider: z.string().trim().max(120).optional().default(""),
  warrantyReference: z.string().trim().max(80).optional().default(""),
  location: z.string().trim().max(120).optional().default(""),
  departmentId: z.string().optional().default(""),
  condition: z.string().trim().max(40).optional().default(""),
  shared: z.boolean().optional().default(false),
  notes: z.string().trim().max(2000).optional().default(""),
});

export const allocationSchema = z.object({
  assetId: z.string().min(1),
  employeeId: z.string().min(1),
  allocationDate: dateField,
  expectedReturn: optionalDate,
  issueCondition: z.string().trim().max(80).optional().default(""),
  accessories: z.string().trim().max(500).optional().default(""),
  remarks: z.string().trim().max(1000).optional().default(""),
});

export const assetReturnSchema = z.object({
  allocationId: z.string().min(1),
  returnDate: dateField,
  condition: z.enum(["excellent", "good", "fair", "damaged", "non_functional", "incomplete"]),
  accessoriesReturned: z.string().trim().max(500).optional().default(""),
  damage: z.string().trim().max(1000).optional().default(""),
  remarks: z.string().trim().max(1000).optional().default(""),
});

export const maintenanceSchema = z.object({
  assetId: z.string().min(1),
  issue: z.string().trim().min(2).max(2000),
  reportedDate: dateField,
  technician: z.string().trim().max(120).optional().default(""),
  vendorId: z.string().optional().default(""),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional().default("normal"),
  maintenanceType: z.enum(["preventive", "corrective", "emergency", "inspection"]),
  startDate: optionalDate,
  completionDate: optionalDate,
  repairCost: z.number().min(0).max(100_000_000).nullable().optional().default(null),
  work: z.string().trim().max(2000).optional().default(""),
  parts: z.string().trim().max(1000).optional().default(""),
  status: z.enum(["open", "assigned", "in_progress", "waiting_for_parts", "completed", "cancelled"]).optional().default("open"),
  resultingCondition: z.string().trim().max(40).optional().default(""),
});

export const assetVendorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  contact: z.string().trim().max(120).optional().default(""),
  phone: z.string().trim().max(30).optional().default(""),
  email: z.union([z.literal(""), z.email()]).optional().default(""),
  address: z.string().trim().max(300).optional().default(""),
  gst: z.string().trim().max(20).optional().default(""),
  vendorType: z.enum(["hardware", "software", "networking", "cctv", "repair", "other"]),
  notes: z.string().trim().max(1000).optional().default(""),
  status: z.enum(["active", "inactive"]).optional().default("active"),
});

export const licenseSchema = z.object({
  software: z.string().trim().min(2).max(120),
  publisher: z.string().trim().max(120).optional().default(""),
  licenseType: z.enum(["subscription", "perpetual", "user", "device", "volume", "trial"]),
  licenseKey: z.string().trim().max(200).optional().default(""),
  purchaseDate: optionalDate,
  expiry: optionalDate,
  renewal: optionalDate,
  seats: z.number().int().min(1).max(100000),
  vendorId: z.string().optional().default(""),
  cost: z.number().min(0).max(100_000_000).nullable().optional().default(null),
  status: z.enum(["active", "expired", "retired"]).optional().default("active"),
});

export const licenseAssignSchema = z.object({
  employeeId: z.string().optional().default(""),
  assetId: z.string().optional().default(""),
});

export const inventoryItemSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().max(80).optional().default(""),
  unit: z.string().trim().min(1).max(20),
  quantity: z.number().int().min(0).max(1_000_000),
  minimum: z.number().int().min(0).max(1_000_000),
  cost: z.number().min(0).max(100_000_000).nullable().optional().default(null),
  vendorId: z.string().optional().default(""),
  location: z.string().trim().max(120).optional().default(""),
  description: z.string().trim().max(500).optional().default(""),
});

export const stockMoveSchema = z.object({
  move: z.enum(["inward", "outward", "adjustment", "transfer", "issue", "return"]),
  quantity: z.number().int().min(0).max(1_000_000),
  employeeId: z.string().optional().default(""),
  location: z.string().trim().max(120).optional().default(""),
  note: z.string().trim().max(300).optional().default(""),
});

export const assetAuditSchema = z.object({
  name: z.string().trim().max(120).optional().default(""),
  departmentId: z.string().optional().default(""),
  location: z.string().trim().max(120).optional().default(""),
  auditor: z.string().trim().max(120).optional().default(""),
  status: z.enum(["pending", "in_progress", "completed", "requires_investigation"]).optional().default("in_progress"),
  assetId: z.string().optional().default(""),
  foundCondition: z.string().trim().max(40).optional().default(""),
  result: z.enum(["", "verified", "missing", "mismatch"]).optional().default(""),
  notes: z.string().trim().max(1000).optional().default(""),
});

export const disposalSchema = z.object({
  assetId: z.string().min(1),
  reason: z.enum(["end_of_life", "beyond_repair", "obsolete", "lost", "sold", "donated", "other"]),
  condition: z.string().trim().max(80).optional().default(""),
  method: z.enum(["retired", "sold", "donated", "scrapped", "other"]),
  disposalDate: dateField,
  notes: z.string().trim().max(1000).optional().default(""),
});

export const assetSettingsSchema = z.object({
  warrantyReminderDays: z.array(z.number().int().min(1).max(365)).max(6),
  licenseReminderDays: z.array(z.number().int().min(1).max(365)).max(6),
});

const clockField = z.string().regex(/^\d{2}:\d{2}$/).optional().default("");

export const ticketCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  group: z.enum(["it", "hr", "administration", "other"]),
  description: z.string().trim().max(300).optional().default(""),
  subcategories: z.array(z.string().trim().min(1).max(80)).max(30).optional().default([]),
  defaultTeamId: z.string().optional().default(""),
  status: z.enum(["active", "inactive"]).optional().default("active"),
});

export const ticketSchema = z.object({
  subject: z.string().trim().min(3).max(160),
  description: z.string().trim().min(5).max(5000),
  categoryId: z.string().min(1),
  subcategory: z.string().trim().max(80).optional().default(""),
  priority: z.enum(["low", "medium", "high", "critical"]),
  assetId: z.string().optional().default(""),
  clientRequestId: z.string().trim().min(8).max(80),
  requesterEmployeeId: z.string().optional().default(""),
});

export const ticketStatusSchema = z.object({
  status: z.enum(["new", "open", "assigned", "in_progress", "pending_employee", "pending_vendor", "resolved", "closed", "reopened", "cancelled"]),
  reason: z.string().trim().max(500).optional().default(""),
  resolution: z.string().trim().max(5000).optional().default(""),
});

export const ticketAssignSchema = z.object({
  assigneeEmployeeId: z.string().min(1),
  teamId: z.string().optional().default(""),
  reason: z.string().trim().max(500).optional().default(""),
});

export const ticketCommentSchema = z.object({
  body: z.string().trim().min(1).max(5000),
  visibility: z.enum(["public", "internal"]).optional().default("public"),
});

export const ticketFeedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comments: z.string().trim().max(2000).optional().default(""),
});

export const supportTeamSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().default(""),
  departmentId: z.string().optional().default(""),
  memberIds: z.array(z.string()).max(50).optional().default([]),
  leadId: z.string().optional().default(""),
  categoryIds: z.array(z.string()).max(30).optional().default([]),
  status: z.enum(["active", "inactive"]).optional().default("active"),
});

export const slaPolicySchema = z.object({
  name: z.string().trim().min(2).max(80),
  priority: z.enum(["low", "medium", "high", "critical"]),
  firstResponseMinutes: z.number().int().min(1).max(525600),
  resolutionMinutes: z.number().int().min(1).max(525600),
  mode: z.enum(["clock", "business"]),
  workStart: clockField,
  workEnd: clockField,
  workingDays: z.array(z.number().int().min(0).max(6)).max(7).optional().default([]),
  excludeHolidays: z.boolean().optional().default(false),
  pauseOnPending: z.boolean().optional().default(false),
  status: z.enum(["active", "inactive"]).optional().default("active"),
});

export const helpdeskSettingsSchema = z.object({
  allowReopen: z.boolean(),
  requireFeedbackBeforeClose: z.boolean(),
  approachMinutes: z.number().int().min(1).max(10080).nullable(),
  escalationRules: z.array(z.object({
    kind: z.enum(["unassigned", "no_first_response", "resolution_approaching", "breached", "critical_unresolved"]),
    afterMinutes: z.number().int().min(1).max(10080),
    notifyAssignee: z.boolean(),
    notifyLead: z.boolean(),
    notifyAdmins: z.boolean(),
    active: z.boolean(),
  })).max(8),
});

export const articleSchema = z.object({
  title: z.string().trim().min(3).max(160),
  category: z.string().trim().max(80).optional().default(""),
  content: z.string().trim().min(5).max(20000),
  status: z.enum(["draft", "published"]).optional().default("draft"),
});

const expenseDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid expense date.");

export const expenseCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  receiptRequired: z.boolean().optional().default(false),
  limitAmount: z.number().min(0).max(100_000_000).nullable().optional().default(null),
  departmentIds: z.array(z.string()).max(50).optional().default([]),
  status: z.enum(["active", "inactive"]).optional().default("active"),
});

export const expenseClaimSchema = z.object({
  title: z.string().trim().min(3).max(160),
  items: z.array(z.object({
    categoryId: z.string().min(1),
    expenseDate,
    amount: z.number().positive().max(100_000_000),
    description: z.string().trim().min(2).max(1000),
    merchant: z.string().trim().max(120).optional().default(""),
    paymentMethod: z.enum(["cash", "card", "upi", "bank", "other"]).optional().default("other"),
    notes: z.string().trim().max(500).optional().default(""),
  })).min(1).max(20),
  tripReference: z.string().trim().max(80).optional().default(""),
  clientReference: z.string().trim().max(80).optional().default(""),
  advanceId: z.string().optional().default(""),
  clientRequestId: z.string().trim().min(8).max(80),
});

export const expenseDecisionSchema = z.object({
  action: z.enum(["approve", "reject", "return", "hold", "release"]),
  reason: z.string().trim().max(1000).optional().default(""),
  approvedAmounts: z.array(z.number().min(0).max(100_000_000)).max(20).optional().default([]),
});

export const expensePaymentSchema = z.object({
  status: z.enum(["processing", "paid", "failed", "on_hold"]),
  paidAmount: z.number().min(0).max(100_000_000).nullable().optional().default(null),
  paymentDate: z.union([z.literal(""), expenseDate]).optional().default(""),
  method: z.string().trim().max(40).optional().default(""),
  reference: z.string().trim().max(80).optional().default(""),
  remarks: z.string().trim().max(500).optional().default(""),
});

export const expenseSettingsSchema = z.object({
  route: z.enum(["", "hr", "manager_then_hr"]),
  managerThreshold: z.number().min(0).max(100_000_000).nullable(),
  overdueDays: z.number().int().min(1).max(365).nullable(),
});

export const travelAdvanceSchema = z.object({
  purpose: z.string().trim().min(3).max(200),
  requestedAmount: z.number().positive().max(100_000_000),
  clientRequestId: z.string().trim().min(8).max(80),
});

export const advanceDecisionSchema = z.object({
  action: z.enum(["approve", "reject"]),
  approvedAmount: z.number().min(0).max(100_000_000).nullable().optional().default(null),
  reason: z.string().trim().max(500).optional().default(""),
});

export const advanceIssueSchema = z.object({
  issuedAmount: z.number().positive().max(100_000_000),
  reference: z.string().trim().max(80).optional().default(""),
});

const trainingDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.");

export const trainingCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  status: z.enum(["active", "inactive"]).optional().default("active"),
});

export const trainingCourseSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(4000).optional().default(""),
  categoryId: z.string().optional().default(""),
  objectives: z.string().trim().max(4000).optional().default(""),
  instructorEmployeeId: z.string().optional().default(""),
  instructorName: z.string().trim().max(120).optional().default(""),
  durationMinutes: z.number().int().min(1).max(100000).nullable().optional().default(null),
  difficulty: z.string().trim().max(40).optional().default(""),
  language: z.string().trim().max(40).optional().default(""),
  departmentIds: z.array(z.string()).max(50).optional().default([]),
  designationIds: z.array(z.string()).max(50).optional().default([]),
  prerequisiteIds: z.array(z.string()).max(20).optional().default([]),
  startDate: z.union([z.literal(""), trainingDate]).optional().default(""),
  endDate: z.union([z.literal(""), trainingDate]).optional().default(""),
  enrollmentDeadline: z.union([z.literal(""), trainingDate]).optional().default(""),
  selfEnrollment: z.boolean().optional().default(false),
  certificateEligible: z.boolean().optional().default(false),
  showScoreOnCertificate: z.boolean().optional().default(false),
  signatory: z.string().trim().max(120).optional().default(""),
  clientRequestId: z.string().trim().min(8).max(80),
});

export const trainingStatusSchema = z.object({ status: z.enum(["draft", "published", "archived"]) });

export const trainingModuleSchema = z.object({
  id: z.string().optional().default(""),
  title: z.string().trim().min(2).max(160),
  summary: z.string().trim().max(1000).optional().default(""),
  published: z.boolean().optional().default(false),
});

export const trainingLessonSchema = z.object({
  id: z.string().optional().default(""),
  moduleId: z.string().min(1),
  title: z.string().trim().min(2).max(160),
  kind: z.enum(["text", "pdf", "image", "video", "link"]),
  body: z.string().trim().max(20000).optional().default(""),
  externalUrl: z.string().trim().max(500).optional().default(""),
  durationSeconds: z.number().int().min(1).max(86400).nullable().optional().default(null),
  published: z.boolean().optional().default(false),
});

export const trainingEnrollSchema = z.object({
  courseId: z.string().min(1),
  employeeIds: z.array(z.string()).max(200).optional().default([]),
  departmentId: z.string().optional().default(""),
  designationId: z.string().optional().default(""),
  dueDate: z.union([z.literal(""), trainingDate]).optional().default(""),
  mandatory: z.boolean().optional().default(false),
  clientRequestId: z.string().trim().min(8).max(80),
});

export const trainingPositionSchema = z.object({ seconds: z.number().int().min(0).max(86400) });

export const trainingQuestionSchema = z.object({
  id: z.string().optional().default(""),
  kind: z.enum(["single", "multiple", "true_false", "short"]),
  prompt: z.string().trim().min(2).max(2000),
  options: z.array(z.object({ id: z.string().optional().default(""), text: z.string().trim().min(1).max(400) })).max(8).optional().default([]),
  correctOptionIds: z.array(z.string()).max(8).optional().default([]),
  marks: z.number().int().min(1).max(100),
});

export const trainingAssessmentSchema = z.object({
  title: z.string().trim().min(2).max(160),
  passingScore: z.number().int().min(0).max(100).nullable().optional().default(null),
  attemptLimit: z.number().int().min(1).max(20).nullable().optional().default(null),
  timeLimitMinutes: z.number().int().min(1).max(480).nullable().optional().default(null),
  randomize: z.boolean().optional().default(false),
  revealAnswers: z.boolean().optional().default(false),
  status: z.enum(["draft", "published"]).optional().default("draft"),
  questions: z.array(trainingQuestionSchema).max(50).optional().default([]),
});

export const trainingAttemptSchema = z.object({
  answers: z.record(z.string(), z.array(z.string().max(2000)).max(8)).optional().default({}),
  shortAnswers: z.record(z.string(), z.string().max(4000)).optional().default({}),
});

export const trainingGradeSchema = z.object({
  awards: z.array(z.object({ questionId: z.string().min(1), marks: z.number().int().min(0).max(100) })).max(50),
});

export const trainingSessionSchema = z.object({
  title: z.string().trim().min(2).max(160),
  courseId: z.string().optional().default(""),
  instructorName: z.string().trim().max(120).optional().default(""),
  date: trainingDate,
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Use a start time."),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, "Use an end time."),
  location: z.string().trim().max(160).optional().default(""),
  meetingLink: z.string().trim().max(500).optional().default(""),
  capacity: z.number().int().min(1).max(5000).nullable().optional().default(null),
});

export const trainingAttendanceSchema = z.object({
  employeeId: z.string().min(1),
  status: z.enum(["present", "absent"]),
});

export const trainingSettingsSchema = z.object({
  reminderDays: z.number().int().min(1).max(90).nullable(),
});

const exitDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.");

export const exitReasonSchema = z.object({
  name: z.string().trim().min(2).max(80),
  status: z.enum(["active", "inactive"]).optional().default("active"),
});

export const exitSettingsSchema = z.object({
  route: z.enum(["", "hr", "manager_then_hr"]),
  standardNoticeDays: z.number().int().min(0).max(365).nullable(),
  departmentNotice: z.array(z.object({ departmentId: z.string().min(1), days: z.number().int().min(0).max(365) })).max(50),
  reminderDays: z.number().int().min(1).max(90).nullable(),
  questions: z.array(z.string().trim().min(3).max(300)).max(20),
});

export const resignationSchema = z.object({
  reasonId: z.string().min(1),
  explanation: z.string().trim().min(3).max(4000),
  proposedLastWorkingDay: exitDate,
  remarks: z.string().trim().max(1000).optional().default(""),
  clientRequestId: z.string().trim().min(8).max(80),
});

export const exitDecisionSchema = z.object({
  action: z.enum(["approve", "reject", "return"]),
  reason: z.string().trim().max(1000).optional().default(""),
  approvedLastWorkingDay: z.union([z.literal(""), exitDate]).optional().default(""),
});

export const noticeAdjustSchema = z.object({
  kind: z.enum(["waiver", "early_release", "extension"]),
  approvedLastWorkingDay: exitDate,
  reason: z.string().trim().min(2).max(1000),
  noticeDays: z.number().int().min(0).max(365).nullable().optional().default(null),
});

export const clearanceTemplateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  items: z.array(z.string().trim().min(2).max(160)).max(30),
  status: z.enum(["active", "inactive"]).optional().default("active"),
});

export const clearanceTaskSchema = z.object({
  status: z.enum(["pending", "in_progress", "completed", "not_applicable", "blocked"]),
  remarks: z.string().trim().max(1000).optional().default(""),
});

export const exitInterviewSchema = z.object({
  date: exitDate,
  interviewerName: z.string().trim().max(120).optional().default(""),
  notes: z.string().trim().max(8000).optional().default(""),
});

export const interviewAnswersSchema = z.object({
  answers: z.array(z.object({ question: z.string().trim().min(2).max(300), answer: z.string().trim().max(4000) })).max(20),
});

export const handoverSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional().default(""),
  assigneeName: z.string().trim().max(120).optional().default(""),
  dueDate: z.union([z.literal(""), exitDate]).optional().default(""),
});

export const handoverStatusSchema = z.object({
  status: z.enum(["pending", "in_progress", "completed"]),
  remarks: z.string().trim().max(1000).optional().default(""),
});

export const settlementSchema = z.object({
  lines: z.array(z.object({
    kind: z.enum(["payable", "deduction"]),
    label: z.string().trim().min(2).max(120),
    amount: z.number().min(0).max(100_000_000),
  })).max(40),
  remarks: z.string().trim().max(1000).optional().default(""),
});

export const settlementPaySchema = z.object({
  paymentDate: exitDate,
  reference: z.string().trim().min(2).max(80),
});

export const exitDocumentSchema = z.object({
  kind: z.enum(["acknowledgment", "acceptance", "notice", "early_release", "relieving", "experience", "settlement", "asset_clearance"]),
  exceptionReason: z.string().trim().max(500).optional().default(""),
});

export const offboardingSchema = z.object({
  system: z.string().trim().min(2).max(80),
  remarks: z.string().trim().max(500).optional().default(""),
});

export const offboardingUpdateSchema = z.object({
  status: z.enum(["pending", "reviewed", "revoked"]),
  remarks: z.string().trim().max(500).optional().default(""),
});

export const withdrawalSchema = z.object({
  reason: z.string().trim().min(2).max(1000),
});

export const withdrawalDecisionSchema = z.object({
  action: z.enum(["accept", "reject"]),
  reason: z.string().trim().min(2).max(1000),
});

export const assetReturnExitSchema = z.object({
  allocationId: z.string().min(1),
  returnDate: exitDate,
  condition: z.string().trim().min(2).max(40),
  accessoriesReturned: z.string().trim().max(200).optional().default(""),
  damage: z.string().trim().max(500).optional().default(""),
  remarks: z.string().trim().max(500).optional().default(""),
});

export const completeExitSchema = z.object({
  actualLastWorkingDay: exitDate,
  assetException: z.string().trim().max(500).optional().default(""),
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
