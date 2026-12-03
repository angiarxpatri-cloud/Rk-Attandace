import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import type { CompanySettings, EmploymentType, SessionUser } from "@/types";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { holidayApplies, type HolidayDate } from "@/lib/holiday";
import { getSettings } from "@/lib/server/settings";

export type LeaveTypePolicy = {
  id: string;
  code: string;
  name: string;
  active: boolean;
  paid: boolean;
  annualAllowance: number;
  accrual: "none" | "monthly" | "yearly";
  carryForwardLimit: number;
  maxConsecutiveDays: number;
  documentRequired: boolean;
  halfDayAllowed: boolean;
  departmentIds: string[];
  employmentTypes: EmploymentType[];
  minTenureMonths: number;
};

export type HolidayRule = {
  id: string;
  date: string;
  name: string;
  scope: "all" | "department";
  departmentId: string;
  recurring: boolean;
};

export type ShiftAssignmentRecord = {
  id: string;
  employeeId: string;
  shiftId: string;
  effectiveDate: string;
};

const BUILT_IN = [
  ["casual", "Casual Leave", true, 8, "yearly", 0, 3, false, true],
  ["sick", "Sick Leave", true, 8, "yearly", 0, 5, false, true],
  ["earned", "Earned Leave", true, 12, "monthly", 12, 15, false, true],
  ["unpaid", "Unpaid Leave", false, 0, "none", 0, 30, false, true],
  ["maternity", "Maternity Leave", true, 182, "none", 0, 182, true, false],
  ["paternity", "Paternity Leave", true, 15, "none", 0, 15, true, false],
  ["compensatory", "Compensatory Off", false, 0, "none", 0, 2, false, true],
] as const;

function mapType(id: string, data: Record<string, unknown>): LeaveTypePolicy {
  return {
    id,
    code: String(data.code ?? id),
    name: String(data.name ?? id),
    active: data.active !== false,
    paid: data.paid !== false,
    annualAllowance: Number(data.annualAllowance ?? 0),
    accrual: data.accrual === "monthly" || data.accrual === "yearly" ? data.accrual : "none",
    carryForwardLimit: Number(data.carryForwardLimit ?? 0),
    maxConsecutiveDays: Number(data.maxConsecutiveDays ?? 30),
    documentRequired: data.documentRequired === true,
    halfDayAllowed: data.halfDayAllowed !== false,
    departmentIds: Array.isArray(data.departmentIds) ? data.departmentIds.map(String) : [],
    employmentTypes: Array.isArray(data.employmentTypes) ? data.employmentTypes.map(String) as EmploymentType[] : [],
    minTenureMonths: Number(data.minTenureMonths ?? 0),
  };
}

export async function ensureLeaveTypes(settings?: CompanySettings) {
  const db = adminDb();
  const existing = await db.collection("leaveTypes").limit(1).get();
  if (!existing.empty) return;
  const current = settings ?? await getSettings();
  const batch = db.batch();
  BUILT_IN.forEach(([code, name, paid, allowance, accrual, carry, maxDays, documentRequired, halfDay]) => {
    const fromSettings = code in current.leavePolicy ? current.leavePolicy[code as keyof typeof current.leavePolicy] : allowance;
    batch.set(db.collection("leaveTypes").doc(code), {
      code,
      name,
      active: true,
      paid,
      annualAllowance: code === "unpaid" ? 0 : fromSettings,
      accrual,
      carryForwardLimit: carry,
      maxConsecutiveDays: maxDays,
      documentRequired,
      halfDayAllowed: halfDay,
      departmentIds: [],
      employmentTypes: code === "maternity" || code === "paternity" ? ["full_time"] : [],
      minTenureMonths: code === "maternity" || code === "paternity" ? 6 : 0,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  await batch.commit();
}

export async function listLeaveTypes() {
  await ensureLeaveTypes();
  const snap = await adminDb().collection("leaveTypes").get();
  return snap.docs.map((doc) => mapType(doc.id, doc.data())).sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveLeaveType(actor: SessionUser, id: string, input: Omit<LeaveTypePolicy, "id">) {
  if (actor.role !== "super_admin" && actor.role !== "hr_admin") throw new ApiError(403, "Only HR can change leave types.");
  const code = input.code.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (code.length < 2) throw new ApiError(400, "Use a short code such as casual or maternity.");
  const ref = adminDb().collection("leaveTypes").doc(id || code);
  await ref.set({ ...input, code, updatedAt: FieldValue.serverTimestamp(), createdAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, { action: "leaveType.save", entity: "leaveTypes", entityId: ref.id, summary: `Saved leave type ${input.name}.` });
  return mapType(ref.id, { ...input, code });
}

export function holidayOn(rules: HolidayRule[], departmentId: string, date: string) {
  return rules.some((rule) => {
    const candidate: HolidayDate = { date: rule.date, scope: rule.scope, departmentId: rule.departmentId, recurring: rule.recurring };
    if (!holidayApplies(candidate, date)) return false;
    return rule.scope === "department" ? rule.departmentId === departmentId : true;
  });
}

export function mapHoliday(id: string, data: Record<string, unknown>): HolidayRule {
  return {
    id,
    date: String(data.date ?? ""),
    name: String(data.name ?? "Holiday"),
    scope: data.scope === "department" ? "department" : "all",
    departmentId: String(data.departmentId ?? ""),
    recurring: data.recurring === true,
  };
}

export function shiftIdOn(assignments: ShiftAssignmentRecord[], employeeId: string, date: string, fallback: string) {
  const match = assignments
    .filter((item) => item.employeeId === employeeId && item.effectiveDate <= date)
    .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
  return match?.shiftId || fallback;
}

export function mapAssignment(id: string, data: Record<string, unknown>): ShiftAssignmentRecord {
  return {
    id,
    employeeId: String(data.employeeId ?? ""),
    shiftId: String(data.shiftId ?? ""),
    effectiveDate: String(data.effectiveDate ?? ""),
  };
}

export async function assignmentsFor(employeeId: string) {
  const snap = await adminDb().collection("shiftAssignments").where("employeeId", "==", employeeId).get();
  return snap.docs.map((doc) => mapAssignment(doc.id, doc.data()));
}

export function monthsEmployed(joiningDate: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(joiningDate)) return 0;
  const start = new Date(`${joiningDate}T00:00:00Z`);
  const end = new Date(`${today}T00:00:00Z`);
  return (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + (end.getUTCMonth() - start.getUTCMonth());
}
