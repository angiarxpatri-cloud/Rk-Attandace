import "server-only";
import { randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { jsPDF } from "jspdf";
import { adminDb } from "@/lib/firebase/admin";
import { payrollCalculationClaim, payrollStatusStep } from "@/lib/payroll-lock";
import { addDays, companyBusinessDate, companyToday, eachDate, shiftMonths, weekdayFromDateString } from "@/lib/time";
import type { SessionUser } from "@/types";
import { audit, stageAudit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso, mapAttendance, mapEmployee, mapLeave, mapShift } from "@/lib/server/mappers";
import { notifyUser } from "@/lib/server/notify";
import { holidayOn, mapHoliday, shiftIdOn, type HolidayRule, type ShiftAssignmentRecord, mapAssignment } from "@/lib/server/policies";
import { getSettings } from "@/lib/server/settings";
import { assemblePayroll, creditPayrollDay, leaveCountsAsUnpaid, paidWeeklyOff, payrollDivisor, payrollFactor, priceStructure, structureEffectiveOn, type PayrollAdjustment } from "@/lib/payroll-math";
import { signedReadUrl, uploadPrivate } from "@/lib/server/storage";

export type SalaryComponent = {
  code: string;
  name: string;
  kind: "earning" | "deduction" | "employer";
  method: "fixed" | "percent";
  value: number;
  percentOf: "basic" | "gross";
  statutoryCode: string;
};

export type PayrollPolicy = {
  basis: "calendar" | "fixed" | "custom";
  fixedWorkingDays: number;
  customDivisor: number;
  countWeeklyOffAsPaid: boolean;
  countHolidayAsPaid: boolean;
  deductUnpaidLeave: boolean;
  lateDeductionEnabled: boolean;
  lateDeductionAmount: number;
  earlyDeductionEnabled: boolean;
  earlyDeductionAmount: number;
  overtimeEnabled: boolean;
  overtimeMultiplier: number;
  overtimeRequiresApproval: boolean;
  payDay: number;
  currency: string;
};

const POLICY: PayrollPolicy = {
  basis: "calendar",
  fixedWorkingDays: 26,
  customDivisor: 30,
  countWeeklyOffAsPaid: true,
  countHolidayAsPaid: true,
  deductUnpaidLeave: true,
  lateDeductionEnabled: false,
  lateDeductionAmount: 0,
  earlyDeductionEnabled: false,
  earlyDeductionAmount: 0,
  overtimeEnabled: false,
  overtimeMultiplier: 1,
  overtimeRequiresApproval: true,
  payDay: 7,
  currency: "INR",
};

const LOCKED = new Set(["FINALIZED", "PAID"]);

function money(value: number) {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function monthEnd(period: string) {
  return addDays(shiftMonths(`${period}-01`, 1), -1);
}

function payDateFor(period: string, payDay: number) {
  const last = Number(monthEnd(period).slice(8));
  const day = Math.min(Math.max(1, Math.floor(payDay) || 1), last);
  return `${period}-${String(day).padStart(2, "0")}`;
}

export function assertPeriod(period: string) {
  if (!/^\d{4}-\d{2}$/.test(period)) throw new ApiError(400, "Choose a payroll month.");
  return period;
}

function payrollActor(actor: SessionUser) {
  if (actor.role !== "super_admin" && actor.role !== "hr_admin") throw new ApiError(403, "Only HR can manage payroll.");
}

export async function getPayrollPolicy(): Promise<PayrollPolicy> {
  const snap = await adminDb().collection("payrollSettings").doc("main").get();
  const data = snap.data() ?? {};
  return {
    ...POLICY,
    ...(["calendar", "fixed", "custom"].includes(String(data.basis)) ? { basis: data.basis as PayrollPolicy["basis"] } : {}),
    fixedWorkingDays: Number(data.fixedWorkingDays ?? POLICY.fixedWorkingDays),
    customDivisor: Number(data.customDivisor ?? POLICY.customDivisor),
    countWeeklyOffAsPaid: data.countWeeklyOffAsPaid !== false,
    countHolidayAsPaid: data.countHolidayAsPaid !== false,
    deductUnpaidLeave: data.deductUnpaidLeave !== false,
    lateDeductionEnabled: data.lateDeductionEnabled === true,
    lateDeductionAmount: Number(data.lateDeductionAmount ?? 0),
    earlyDeductionEnabled: data.earlyDeductionEnabled === true,
    earlyDeductionAmount: Number(data.earlyDeductionAmount ?? 0),
    overtimeEnabled: data.overtimeEnabled === true,
    overtimeMultiplier: Number(data.overtimeMultiplier ?? 1),
    overtimeRequiresApproval: data.overtimeRequiresApproval !== false,
    payDay: Number(data.payDay ?? POLICY.payDay),
    currency: String(data.currency ?? "INR"),
  };
}

export async function savePayrollPolicy(actor: SessionUser, input: PayrollPolicy) {
  payrollActor(actor);
  if (input.fixedWorkingDays < 1 || input.customDivisor < 1) throw new ApiError(400, "The day divisor must be at least 1.");
  await adminDb().collection("payrollSettings").doc("main").set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, { action: "payroll.settings", entity: "payrollSettings", entityId: "main", summary: "Updated payroll calculation policy." });
  return getPayrollPolicy();
}

function cleanComponents(components: SalaryComponent[]) {
  const codes = new Set<string>();
  const rows = components.map((item) => ({
    code: item.code.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
    name: item.name.trim(),
    kind: item.kind,
    method: item.method,
    value: money(item.value),
    percentOf: item.percentOf === "gross" ? "gross" as const : "basic" as const,
    statutoryCode: item.statutoryCode.trim().toLowerCase(),
  }));
  if (!rows.some((item) => item.kind === "earning")) throw new ApiError(400, "Add at least one earning.");
  rows.forEach((item) => {
    if (item.code.length < 2 || item.name.length < 2) throw new ApiError(400, "Each component needs a name and a code.");
    if (codes.has(item.code)) throw new ApiError(400, "Component codes must be unique.");
    codes.add(item.code);
    if (item.value < 0) throw new ApiError(400, "Component amounts cannot be negative.");
    if (item.method === "percent" && item.value > 100) throw new ApiError(400, "A percentage cannot be above 100.");
  });
  const basic = rows.find((item) => item.code === "basic" && item.kind === "earning");
  if (!basic || basic.method !== "fixed") throw new ApiError(400, "Add a fixed Basic earning. Other components can be a percentage of basic or gross.");
  return rows;
}

export { priceStructure };

export async function listStructures() {
  const snap = await adminDb().collection("salaryStructures").get();
  return snap.docs.map((doc) => {
    const data = doc.data();
    return {
      id: doc.id,
      name: String(data.name ?? ""),
      code: String(data.code ?? ""),
      active: data.active !== false,
      components: (Array.isArray(data.components) ? data.components : []) as SalaryComponent[],
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveStructure(actor: SessionUser, id: string, input: { name: string; code: string; active: boolean; components: SalaryComponent[] }) {
  payrollActor(actor);
  const components = cleanComponents(input.components);
  const totals = priceStructure(components);
  const code = input.code.trim().toUpperCase();
  const clash = await adminDb().collection("salaryStructures").where("code", "==", code).get();
  if (clash.docs.some((doc) => doc.id !== id)) throw new ApiError(409, "A salary structure already uses that code.");
  const ref = id ? adminDb().collection("salaryStructures").doc(id) : adminDb().collection("salaryStructures").doc();
  await ref.set({ name: input.name.trim(), code, active: input.active, components, monthlyGross: totals.gross, monthlyNet: totals.net, annualCtc: totals.ctc, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, { action: "payroll.structure", entity: "salaryStructures", entityId: ref.id, summary: `Saved salary structure ${input.name}.` });
  return { id: ref.id, ...totals };
}

function row(doc: { id: string; data: () => FirebaseFirestore.DocumentData | undefined }) {
  // Document fields are checked at each call site. A closed interface would hide new payroll fields.
  return { id: doc.id, ...(doc.data() ?? {}) } as { id: string; [key: string]: unknown };
}

export async function listStatutory() {
  const snap = await adminDb().collection("statutorySettings").get();
  return snap.docs.map((doc) => row(doc)).sort((a, b) => String(b.effectiveFrom ?? "").localeCompare(String(a.effectiveFrom ?? "")));
}

export async function saveStatutory(actor: SessionUser, id: string, input: { name: string; code: string; effectiveFrom: string; employeeRate: number; employerRate: number; wageCeiling: number; appliesToAll: boolean; active: boolean }) {
  payrollActor(actor);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveFrom)) throw new ApiError(400, "Choose the date this statutory rule starts.");
  const ref = id ? adminDb().collection("statutorySettings").doc(id) : adminDb().collection("statutorySettings").doc();
  await ref.set({ ...input, code: input.code.toLowerCase(), employeeRate: money(input.employeeRate), employerRate: money(input.employerRate), wageCeiling: money(input.wageCeiling), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, { action: "payroll.statutory", entity: "statutorySettings", entityId: ref.id, summary: `Saved statutory rule ${input.name} from ${input.effectiveFrom}.` });
  return { id: ref.id };
}

function mapProfile(id: string, data: Record<string, unknown> | undefined) {
  return {
    employeeId: id,
    structureId: String(data?.structureId ?? ""),
    effectiveFrom: String(data?.effectiveFrom ?? ""),
    separationDate: String(data?.separationDate ?? ""),
    bankName: String(data?.bankName ?? ""),
    bankLast4: String(data?.bankLast4 ?? ""),
    ifsc: String(data?.ifsc ?? ""),
    revisions: Array.isArray(data?.revisions) ? data.revisions : [],
  };
}

export async function getSalaryProfile(actor: SessionUser, employeeId: string) {
  if (actor.role === "kiosk") throw new ApiError(403, "Kiosk accounts cannot view salary.");
  if (actor.role === "employee" && actor.employeeId !== employeeId) throw new ApiError(403, "You can only view your own salary.");
  if (actor.role !== "employee" && actor.role !== "hr_admin" && actor.role !== "super_admin") throw new ApiError(403, "You cannot view salary records.");
  const [profileSnap, employeeSnap, structures, settings] = await Promise.all([
    adminDb().collection("employeeSalaryProfiles").doc(employeeId).get(),
    adminDb().collection("employees").doc(employeeId).get(),
    listStructures(),
    getSettings(),
  ]);
  if (!employeeSnap.exists) throw new ApiError(404, "Employee was not found.");
  const profile = mapProfile(employeeId, profileSnap.data());
  const revisionRefs = (profile.revisions as { structureId?: string; effectiveFrom?: string }[]).flatMap((item) => item.structureId && item.effectiveFrom ? [{ structureId: String(item.structureId), effectiveFrom: String(item.effectiveFrom) }] : []);
  const today = companyToday(settings.timezone);
  const applicableId = structureEffectiveOn({ ...profile, revisions: revisionRefs }, today);
  const applicableFrom = revisionRefs.filter((item) => item.effectiveFrom <= today).sort((left, right) => right.effectiveFrom.localeCompare(left.effectiveFrom))[0]?.effectiveFrom ?? (profile.effectiveFrom <= today ? profile.effectiveFrom : "");
  const structure = structures.find((item) => item.id === applicableId);
  const priced = structure ? priceStructure(structure.components as SalaryComponent[]) : null;
  return {
    employee: mapEmployee(employeeSnap.id, employeeSnap.data() ?? {}),
    profile,
    applicableFrom,
    structure: structure ? { id: structure.id, name: structure.name, components: structure.components } : null,
    estimate: priced,
  };
}

export async function assignSalary(actor: SessionUser, input: { employeeId: string; structureId: string; effectiveFrom: string; separationDate: string; bankName: string; bankLast4: string; ifsc: string; reason: string }) {
  payrollActor(actor);
  if (input.reason.trim().length < 3) throw new ApiError(400, "Add a reason for this salary assignment.");
  const structureSnap = await adminDb().collection("salaryStructures").doc(input.structureId).get();
  if (!structureSnap.exists) throw new ApiError(404, "Salary structure was not found.");
  if (structureSnap.data()?.active === false) throw new ApiError(409, "That salary structure is inactive.");
  const employeeSnap = await adminDb().collection("employees").doc(input.employeeId).get();
  if (!employeeSnap.exists) throw new ApiError(404, "Employee was not found.");
  const ref = adminDb().collection("employeeSalaryProfiles").doc(input.employeeId);
  const priced = priceStructure((structureSnap.data()?.components ?? []) as SalaryComponent[]);
  await adminDb().runTransaction(async (tx) => {
    const current = await tx.get(ref);
    const previous = current.data() ?? {};
    const revisions = Array.isArray(previous.revisions) ? previous.revisions : [];
    if (revisions.some((item: { effectiveFrom?: string }) => item.effectiveFrom === input.effectiveFrom)) {
      throw new ApiError(409, "A salary revision already starts on that date.");
    }
    const nextRevisions = [...revisions, { structureId: input.structureId, effectiveFrom: input.effectiveFrom, reason: input.reason.trim(), byName: actor.displayName, at: new Date().toISOString(), gross: priced.gross, net: priced.net }].slice(-40);
    const latest = [...nextRevisions].sort((left: { effectiveFrom?: string }, right: { effectiveFrom?: string }) => String(right.effectiveFrom ?? "").localeCompare(String(left.effectiveFrom ?? "")))[0] as { structureId?: string; effectiveFrom?: string };
    const bankLast4 = input.bankLast4.replace(/\D/g, "").slice(-4);
    tx.set(ref, {
      employeeId: input.employeeId,
      structureId: String(latest?.structureId ?? input.structureId),
      effectiveFrom: String(latest?.effectiveFrom ?? input.effectiveFrom),
      separationDate: input.separationDate || String(previous.separationDate ?? ""),
      bankName: input.bankName.trim() || String(previous.bankName ?? ""),
      bankLast4: bankLast4 || String(previous.bankLast4 ?? ""),
      ifsc: input.ifsc.trim().toUpperCase() || String(previous.ifsc ?? ""),
      revisions: nextRevisions,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  });
  await audit(actor, { action: "payroll.assign", entity: "employeeSalaryProfiles", entityId: input.employeeId, summary: `Assigned a salary structure from ${input.effectiveFrom}.`, reason: input.reason });
}

function wordsUnder1000(value: number): string {
  const ones = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  if (value < 20) return ones[value];
  if (value < 100) return `${tens[Math.floor(value / 10)]}${value % 10 ? ` ${ones[value % 10]}` : ""}`;
  return `${ones[Math.floor(value / 100)]} hundred${value % 100 ? ` ${wordsUnder1000(value % 100)}` : ""}`;
}

export function amountInWords(value: number) {
  const rupees = Math.floor(Math.abs(value));
  const paise = Math.round((Math.abs(value) - rupees) * 100);
  const crore = Math.floor(rupees / 10000000);
  const lakh = Math.floor((rupees % 10000000) / 100000);
  const thousand = Math.floor((rupees % 100000) / 1000);
  const rest = rupees % 1000;
  const parts = [
    crore ? `${wordsUnder1000(crore)} crore` : "",
    lakh ? `${wordsUnder1000(lakh)} lakh` : "",
    thousand ? `${wordsUnder1000(thousand)} thousand` : "",
    rest ? wordsUnder1000(rest) : "",
  ].filter(Boolean);
  const rupeeWords = parts.join(" ") || "zero";
  return `${rupeeWords} rupees${paise ? ` and ${wordsUnder1000(paise)} paise` : ""} only`;
}

type PayrollWrite = { ref: FirebaseFirestore.DocumentReference; data?: FirebaseFirestore.DocumentData; delete?: boolean };

async function commitWrites(writes: PayrollWrite[]) {
  for (let index = 0; index < writes.length; index += 400) {
    const batch = adminDb().batch();
    writes.slice(index, index + 400).forEach((write) => {
      if (write.delete) batch.delete(write.ref);
      else batch.set(write.ref, write.data ?? {}, { merge: true });
    });
    await batch.commit();
  }
}

export async function calculatePayroll(actor: SessionUser, periodInput: string) {
  payrollActor(actor);
  const period = assertPeriod(periodInput);
  const run = adminDb().collection("payrollRuns").doc(period);
  const nonce = randomUUID();
  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(run);
    const data = snap.data() ?? {};
    const verdict = payrollCalculationClaim({
      status: String(data.status ?? ""),
      calculating: data.calculating === true,
      startedAtMs: Number(data.calculationStartedAtMs ?? 0),
      now: Date.now(),
    });
    if (verdict === "locked") throw new ApiError(409, "This payroll month is locked. Finalized figures are not recalculated.");
    if (verdict === "reopen") throw new ApiError(409, "Reopen this payroll month before calculating it again.");
    if (verdict === "busy") throw new ApiError(409, "Payroll calculation is already running for this month.");
    tx.set(run, {
      calculating: true,
      calculationNonce: nonce,
      calculationStartedAtMs: Date.now(),
      status: String(data.status || "DRAFT"),
      locked: false,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  });
  try {
    await calculatePayrollBody(actor, period, run, nonce);
  } catch (error) {
    const snap = await run.get();
    if (String(snap.data()?.calculationNonce) === nonce) await run.set({ calculating: false }, { merge: true }).catch(() => undefined);
    throw error;
  }
}

async function calculatePayrollBody(actor: SessionUser, period: string, run: FirebaseFirestore.DocumentReference, nonce: string) {
  const start = `${period}-01`;
  const end = monthEnd(period);
  const settings = await getSettings();
  const policy = await getPayrollPolicy();
  const today = companyBusinessDate(settings.timezone, settings.dayBoundary);
  const [employeesSnap, profileSnap, structureSnap, attendanceSnap, leaveSnap, holidaySnap, shiftSnap, assignmentSnap, statutorySnap, departmentSnap, designationSnap, existingRecords] = await Promise.all([
    adminDb().collection("employees").get(),
    adminDb().collection("employeeSalaryProfiles").get(),
    adminDb().collection("salaryStructures").get(),
    adminDb().collection("attendance").where("date", ">=", start).where("date", "<=", end).get(),
    adminDb().collection("leaveApplications").where("status", "==", "approved").get(),
    adminDb().collection("holidays").get(),
    adminDb().collection("shifts").get(),
    adminDb().collection("shiftAssignments").get(),
    adminDb().collection("statutorySettings").get(),
    adminDb().collection("departments").get(),
    adminDb().collection("designations").get(),
    adminDb().collection("payrollRecords").where("period", "==", period).get(),
  ]);
  const priorAdjustments = new Map<string, (PayrollAdjustment & { reason?: string; byName?: string; at?: string })[]>();
  existingRecords.docs.forEach((doc) => {
    const items = Array.isArray(doc.data().adjustments) ? doc.data().adjustments as { kind?: string; amount?: number; reason?: string; byName?: string; at?: string }[] : [];
    const kept: (PayrollAdjustment & { reason?: string; byName?: string; at?: string })[] = [];
    items.forEach((item) => {
      if (item.kind === "earning" || item.kind === "deduction") {
        kept.push({ kind: item.kind, amount: money(Number(item.amount ?? 0)), reason: item.reason, byName: item.byName, at: item.at });
      }
    });
    if (kept.length) priorAdjustments.set(doc.id, kept);
  });
  const departmentNames = new Map(departmentSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "")]));
  const designationNames = new Map(designationSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "")]));
  const structures = new Map(structureSnap.docs.map((doc) => [doc.id, doc.data()]));
  const profiles = new Map(profileSnap.docs.map((doc) => [doc.id, doc.data()]));
  const shifts = new Map(shiftSnap.docs.map((doc) => [doc.id, mapShift(doc.id, doc.data())]));
  const holidays: HolidayRule[] = holidaySnap.docs.map((doc) => mapHoliday(doc.id, doc.data()));
  const assignments: ShiftAssignmentRecord[] = assignmentSnap.docs.map((doc) => mapAssignment(doc.id, doc.data()));
  const attendance = new Map(attendanceSnap.docs.map((doc) => {
    const record = mapAttendance(doc.id, doc.data());
    return [`${record.employeeId}_${record.date}`, record];
  }));
  const leaves = new Map<string, ReturnType<typeof mapLeave>[]>();
  leaveSnap.docs.forEach((doc) => {
    const leave = mapLeave(doc.id, doc.data());
    if (leave.endDate < start || leave.startDate > end) return;
    const list = leaves.get(leave.employeeId) ?? [];
    list.push(leave);
    leaves.set(leave.employeeId, list);
  });
  const statutory = statutorySnap.docs.map((doc) => row(doc)).filter((item) => item.active !== false && String(item.effectiveFrom ?? "") <= end);
  const writes: PayrollWrite[] = [];
  const kept = new Set<string>();
  let gross = 0;
  let deductions = 0;
  let net = 0;
  let errors = 0;
  let count = 0;
  employeesSnap.docs.forEach((doc) => {
    const employee = mapEmployee(doc.id, doc.data());
    if (employee.status === "terminated" && !profiles.get(doc.id)?.separationDate) {
      kept.add(`${doc.id}_${period}`);
      return;
    }
    if (employee.joiningDate && employee.joiningDate > end) return;
    const profile = profiles.get(doc.id);
    const revisions = Array.isArray(profile?.revisions) ? profile.revisions as { structureId?: string; effectiveFrom?: string }[] : [];
    const structureId = profile ? structureEffectiveOn({
      structureId: String(profile.structureId ?? ""),
      effectiveFrom: String(profile.effectiveFrom ?? ""),
      revisions: revisions.flatMap((item) => item.structureId && item.effectiveFrom ? [{ structureId: String(item.structureId), effectiveFrom: String(item.effectiveFrom) }] : []),
    }, end) : "";
    const structure = structureId ? structures.get(structureId) : undefined;
    const ref = adminDb().collection("payrollRecords").doc(`${doc.id}_${period}`);
    kept.add(ref.id);
    if (!profile || !structure) {
      errors += 1;
      writes.push({ ref, data: { employeeId: doc.id, employeeName: employee.fullName, employeeCode: employee.employeeCode, period, error: "No salary structure is effective for this month.", status: "DRAFT", lines: [], adjustments: [], gross: 0, totalDeductions: 0, net: 0, paidDays: 0, unpaidDays: 0, updatedAt: FieldValue.serverTimestamp() } });
      return;
    }
    const components = (structure.components ?? []) as SalaryComponent[];
    const full = priceStructure(components);
    const separation = String(profile.separationDate ?? "");
    const serviceEnd = separation && separation < end ? separation : end;
    const serviceStart = employee.joiningDate > start ? employee.joiningDate : start;
    let paid = 0;
    let unpaid = 0;
    let weeklyOffs = 0;
    let holidayCount = 0;
    let unpaidLeave = 0;
    let lateCount = 0;
    let earlyCount = 0;
    let overtimeMinutes = 0;
    if (serviceStart <= serviceEnd) {
      for (const date of eachDate(serviceStart, serviceEnd)) {
        const shiftId = shiftIdOn(assignments, employee.id, date, employee.shiftId);
        const shift = shifts.get(shiftId);
        const offs = employee.weeklyOff.length ? employee.weeklyOff : shift?.weeklyOff ?? [];
        const weekday = weekdayFromDateString(date);
        const leave = (leaves.get(employee.id) ?? []).find((item) => item.startDate <= date && date <= item.endDate);
        const record = attendance.get(`${employee.id}_${date}`);
        const credit = creditPayrollDay({
          today,
          date,
          holidayPaid: holidayOn(holidays, employee.departmentId, date) && policy.countHolidayAsPaid,
          weeklyOffPaid: paidWeeklyOff({ weekday, weeklyOff: offs, workingDays: settings.workingDays, countAsPaid: policy.countWeeklyOffAsPaid }),
          leave: leave ? { halfDay: leave.halfDay === true && leave.startDate === leave.endDate, unpaid: leaveCountsAsUnpaid(leave.deductsBalance, policy.deductUnpaidLeave) } : null,
          record: record ? { status: record.status, lateMinutes: record.lateMinutes, earlyMinutes: record.earlyMinutes, overtimeMinutes: record.overtimeMinutes } : null,
          countOvertime: policy.overtimeEnabled && shift?.overtimeEligible === true && !policy.overtimeRequiresApproval,
        });
        paid += credit.paid;
        unpaid += credit.unpaid;
        weeklyOffs += credit.weeklyOffs;
        holidayCount += credit.holidays;
        unpaidLeave += credit.unpaidLeave;
        lateCount += credit.late;
        earlyCount += credit.early;
        overtimeMinutes += credit.overtimeMinutes;
      }
    }
    const divisor = payrollDivisor(policy.basis, eachDate(start, end).length, policy.fixedWorkingDays, policy.customDivisor);
    const factor = payrollFactor(paid, divisor);
    const overtimeHours = overtimeMinutes / 60;
    const hourly = divisor > 0 ? (full.gross / divisor / 8) * policy.overtimeMultiplier : 0;
    const settled = assemblePayroll({
      lines: full.lines.map((line) => ({ code: line.code, name: line.name, kind: line.kind, amount: line.amount ?? 0, percentOf: line.percentOf, statutoryCode: line.statutoryCode })),
      basic: components.find((item) => item.code === "basic")?.value ?? 0,
      gross: full.gross,
      factor,
      statutory: statutory.flatMap((item) => item.code ? [{ code: String(item.code), effectiveFrom: String(item.effectiveFrom ?? ""), wageCeiling: Number(item.wageCeiling ?? 0), employeeRate: Number(item.employeeRate ?? 0), employerRate: Number(item.employerRate ?? 0) }] : []),
      overtimeAmount: money(overtimeHours * hourly),
      lateAmount: policy.lateDeductionEnabled ? money(lateCount * policy.lateDeductionAmount) : 0,
      earlyAmount: policy.earlyDeductionEnabled ? money(earlyCount * policy.earlyDeductionAmount) : 0,
      adjustments: priorAdjustments.get(ref.id) ?? [],
    });
    const lines = settled.lines;
    const earned = settled.gross;
    const deducted = settled.totalDeductions;
    const payable = settled.net;
    gross += earned;
    deductions += deducted;
    net += payable;
    count += 1;
    writes.push({ ref, data: {
      employeeId: employee.id,
      employeeName: employee.fullName,
      employeeCode: employee.employeeCode,
      departmentId: employee.departmentId,
      departmentName: departmentNames.get(employee.departmentId) ?? "",
      designationName: designationNames.get(employee.designationId) ?? "",
      period,
      structureId,
      lines,
      gross: earned,
      totalDeductions: deducted,
      net: payable,
      annualCtc: full.ctc,
      paidDays: money(paid),
      unpaidDays: money(unpaid),
      weeklyOffs,
      holidays: holidayCount,
      unpaidLeaveDays: money(unpaidLeave),
      overtimeMinutes,
      factor: money(factor),
      divisor,
      basis: policy.basis,
      bankLast4: String(profile.bankLast4 ?? ""),
      error: "",
      adjustments: priorAdjustments.get(ref.id) ?? [],
      status: "DRAFT",
      amountWords: amountInWords(payable),
      updatedAt: FieldValue.serverTimestamp(),
    } });
  });
  const existing = await adminDb().collection("payrollRecords").where("period", "==", period).get();
  existing.docs.forEach((doc) => { if (!kept.has(doc.id)) writes.push({ ref: doc.ref, delete: true }); });
  const guard = await run.get();
  if (String(guard.data()?.calculationNonce) !== nonce) throw new ApiError(409, "Another payroll calculation took over this month. Run it again.");
  writes.push({ ref: run, data: { period, status: "DRAFT", locked: false, calculating: false, calculationNonce: nonce, employeeCount: count, errors, gross: money(gross), totalDeductions: money(deductions), net: money(net), updatedAt: FieldValue.serverTimestamp(), updatedBy: actor.uid } });
  await commitWrites(writes);
  await audit(actor, { action: "payroll.calculate", entity: "payrollRuns", entityId: period, summary: `Calculated payroll for ${period}.` });
  return { period, count, errors, gross: money(gross), deductions: money(deductions), net: money(net) };
}

export async function payrollPreview(actor: SessionUser, periodInput: string) {
  payrollActor(actor);
  const period = assertPeriod(periodInput);
  const [run, records] = await Promise.all([
    adminDb().collection("payrollRuns").doc(period).get(),
    adminDb().collection("payrollRecords").where("period", "==", period).get(),
  ]);
  return {
    run: run.exists ? row(run) : null,
    records: records.docs.map((doc) => row(doc)).sort((a, b) => String(a.employeeName ?? "").localeCompare(String(b.employeeName ?? ""))),
  };
}

async function setRunStatus(actor: SessionUser, period: string, from: string[], to: string, extra: Record<string, unknown> = {}) {
  payrollActor(actor);
  const ref = adminDb().collection("payrollRuns").doc(assertPeriod(period));
  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ApiError(404, "Calculate this month before changing its status.");
    const current = String(snap.data()?.status ?? "");
    const step = payrollStatusStep(current, from, to);
    if (step === "reject") throw new ApiError(409, "This payroll month cannot move to that status.");
    if (step === "resume") return;
    tx.set(ref, { status: to, locked: LOCKED.has(to), ...extra, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    stageAudit(tx, actor, {
      action: `payroll.${to.toLowerCase()}`,
      entity: "payrollRuns",
      entityId: period,
      summary: `Payroll ${period} is now ${to}.`,
      before: { status: current },
      after: { status: to },
    });
  });
  const records = await adminDb().collection("payrollRecords").where("period", "==", period).get();
  await commitWrites(records.docs.map((doc) => ({ ref: doc.ref, data: { status: to, updatedAt: FieldValue.serverTimestamp() } })));
}

export async function submitPayroll(actor: SessionUser, period: string) {
  const preview = await payrollPreview(actor, period);
  if ((preview.records as { error?: string }[]).some((record) => record.error)) throw new ApiError(409, "Resolve the missing salary records before submitting.");
  await setRunStatus(actor, period, ["DRAFT"], "PENDING_APPROVAL");
}

export async function approvePayroll(actor: SessionUser, period: string) {
  await setRunStatus(actor, period, ["PENDING_APPROVAL"], "APPROVED", { approvedBy: actor.uid, approvedAt: FieldValue.serverTimestamp() });
}

export async function finalizePayroll(actor: SessionUser, period: string) {
  await setRunStatus(actor, period, ["APPROVED"], "FINALIZED", { finalizedAt: FieldValue.serverTimestamp() });
  const records = await adminDb().collection("payrollRecords").where("period", "==", period).get();
  await Promise.all(records.docs.map(async (doc) => {
    const data = doc.data();
    const employee = await adminDb().collection("employees").doc(String(data.employeeId)).get();
    const authUid = String(employee.data()?.authUid ?? "");
    await notifyUser(authUid, { title: "Payslip ready", body: `Your payslip for ${period} is ready.`, type: "payroll", href: "/employee/payslips", dedupeKey: `payslip:${doc.id}` }).catch(() => undefined);
  }));
}

export async function cancelPayroll(actor: SessionUser, period: string) {
  await setRunStatus(actor, period, ["DRAFT", "PENDING_APPROVAL", "APPROVED"], "CANCELLED");
}

export async function reopenPayroll(actor: SessionUser, period: string) {
  await setRunStatus(actor, period, ["CANCELLED", "PENDING_APPROVAL"], "DRAFT", { locked: false });
}

export async function adjustPayroll(actor: SessionUser, recordId: string, input: { amount: number; kind: "earning" | "deduction"; reason: string }) {
  payrollActor(actor);
  if (input.reason.trim().length < 3) throw new ApiError(400, "A correction needs a reason.");
  const ref = adminDb().collection("payrollRecords").doc(recordId);
  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ApiError(404, "Payroll record was not found.");
    const data = snap.data() ?? {};
    if (LOCKED.has(String(data.status))) throw new ApiError(409, "Locked payroll cannot be changed.");
    const adjustments = Array.isArray(data.adjustments) ? data.adjustments : [];
    const next = [...adjustments, { amount: money(Math.abs(input.amount)), kind: input.kind, reason: input.reason.trim(), byName: actor.displayName, at: new Date().toISOString() }];
    const extraEarning = next.filter((item) => item.kind === "earning").reduce((sum, item) => sum + item.amount, 0);
    const extraDeduction = next.filter((item) => item.kind === "deduction").reduce((sum, item) => sum + item.amount, 0);
    const lines = Array.isArray(data.lines) ? data.lines as { kind: string; amount: number }[] : [];
    const earned = lines.filter((line) => line.kind === "earning").reduce((sum, line) => sum + Number(line.amount), 0) + extraEarning;
    const deducted = lines.filter((line) => line.kind === "deduction").reduce((sum, line) => sum + Number(line.amount), 0) + extraDeduction;
    const net = money(earned - deducted);
    tx.set(ref, { adjustments: next, gross: money(earned), totalDeductions: money(deducted), net, amountWords: amountInWords(net), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    stageAudit(tx, actor, { action: "payroll.adjust", entity: "payrollRecords", entityId: recordId, summary: "Adjusted a payroll record.", reason: input.reason });
  });
}

export async function markPaid(actor: SessionUser, period: string, input: { date: string; reference: string; method: string; notes: string }) {
  payrollActor(actor);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || input.reference.trim().length < 2) throw new ApiError(400, "Enter the payment date and a reference number.");
  const current = await adminDb().collection("payrollRuns").doc(assertPeriod(period)).get();
  const recorded = current.data()?.payment as { reference?: string } | undefined;
  if (String(current.data()?.status ?? "") === "PAID") {
    if (String(recorded?.reference ?? "") === input.reference.trim()) return;
    throw new ApiError(409, "A payment is already recorded for this month. It was not replaced.");
  }
  await setRunStatus(actor, period, ["FINALIZED", "PAID"], "PAID", {
    payment: { date: input.date, reference: input.reference.trim(), method: input.method, notes: input.notes.trim(), recordedBy: actor.displayName },
  });
  const records = await adminDb().collection("payrollRecords").where("period", "==", period).get();
  const payment = { date: input.date, reference: input.reference.trim(), method: input.method, notes: input.notes.trim() };
  await commitWrites(records.docs.map((doc) => ({ ref: doc.ref, data: { payment } })));
}

export async function payrollSummary(actor: SessionUser, periodInput: string) {
  payrollActor(actor);
  const period = assertPeriod(periodInput);
  const preview = await payrollPreview(actor, period);
  const runs = await adminDb().collection("payrollRuns").get();
  const trend = runs.docs.map((doc) => ({ period: doc.id, net: Number(row(doc).net ?? 0), gross: Number(row(doc).gross ?? 0) })).sort((a, b) => a.period.localeCompare(b.period));
  const records = preview.records as { departmentName?: string; net?: number; error?: string; status?: string }[];
  const departments = new Map<string, number>();
  records.forEach((record) => {
    if (record.error) return;
    const name = record.departmentName || "Unassigned";
    departments.set(name, (departments.get(name) ?? 0) + Number(record.net ?? 0));
  });
  const employees = await adminDb().collection("employees").where("status", "==", "active").get();
  const policy = await getPayrollPolicy();
  const nextMonth = shiftMonths(`${period}-01`, 1).slice(0, 7);
  const payrollEntities = new Set(["payrollRuns", "payrollRecords", "salaryStructures", "employeeSalaryProfiles", "payrollSettings", "statutorySettings"]);
  const logs = await adminDb().collection("auditLogs").orderBy("createdAt", "desc").limit(80).get();
  const activity = logs.docs.map((doc) => {
    const data = doc.data();
    return { id: doc.id, summary: String(data.summary ?? ""), actorName: String(data.actorName ?? ""), at: iso(data.createdAt), entity: String(data.entity ?? "") };
  }).filter((item) => payrollEntities.has(item.entity)).slice(0, 6);
  const upcoming = [1, 2, 3].map((offset) => {
    const month = shiftMonths(`${period}-01`, offset).slice(0, 7);
    return { period: month, payDate: payDateFor(month, policy.payDay) };
  });
  return {
    period,
    activeEmployees: employees.size,
    gross: Number(preview.run?.gross ?? 0),
    deductions: Number(preview.run?.totalDeductions ?? 0),
    net: Number(preview.run?.net ?? 0),
    status: String(preview.run?.status ?? "NOT_STARTED"),
    processed: preview.run ? Number(preview.run.employeeCount ?? 0) : 0,
    pending: ["DRAFT", "PENDING_APPROVAL"].includes(String(preview.run?.status ?? "")) ? Number(preview.run?.employeeCount ?? 0) : 0,
    errors: Number(preview.run?.errors ?? 0),
    payslips: records.filter((record) => !record.error && (record.status === "FINALIZED" || record.status === "PAID")).length,
    paymentPending: records.filter((record) => record.status === "FINALIZED").length,
    currency: policy.currency,
    trend,
    departments: [...departments.entries()].map(([name, total]) => ({ name, total: money(total) })),
    payDate: payDateFor(nextMonth, policy.payDay),
    activity,
    upcoming,
  };
}

export async function ownPayslips(actor: SessionUser) {
  if (!actor.employeeId) throw new ApiError(404, "No employee profile is linked to this login.");
  const snap = await adminDb().collection("payrollRecords").where("employeeId", "==", actor.employeeId).get();
  return snap.docs.map((doc) => row(doc)).filter((item) => item.status === "FINALIZED" || item.status === "PAID").sort((a, b) => String(b.period).localeCompare(String(a.period)));
}

export async function payslipPdf(actor: SessionUser, recordId: string) {
  const snap = await adminDb().collection("payrollRecords").doc(recordId).get();
  if (!snap.exists) throw new ApiError(404, "Payslip was not found.");
  const data = snap.data() ?? {};
  const own = actor.role === "employee" && actor.employeeId === data.employeeId;
  if (!own && actor.role !== "hr_admin" && actor.role !== "super_admin") throw new ApiError(403, "You cannot open this payslip.");
  if (actor.role === "employee" && data.status !== "FINALIZED" && data.status !== "PAID") throw new ApiError(403, "This payslip is not finalized.");
  const settings = await getSettings();
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  if (settings.logoURL.startsWith("http")) {
    try {
      const response = await fetch(settings.logoURL);
      if (response.ok) {
        const bytes = Buffer.from(await response.arrayBuffer());
        const kind = response.headers.get("content-type")?.includes("png") ? "PNG" : "JPEG";
        doc.addImage(bytes.toString("base64"), kind, 430, 28, 120, 36);
      }
    } catch {
      // The payslip remains valid when the logo file cannot be read.
    }
  }
  doc.setFontSize(16);
  doc.text(settings.companyName || "RK Life Care Inc", 40, 48);
  doc.setFontSize(10);
  doc.text(`${settings.address || ""}  ${settings.email || ""}`.trim(), 40, 66);
  doc.setFontSize(14);
  doc.text(`Payslip · ${data.period}`, 40, 100);
  doc.setFontSize(11);
  const rows = [
    ["Employee", `${data.employeeName} (${data.employeeCode})`],
    ["Department", String(data.departmentName || "—")],
    ["Designation", String(data.designationName || "—")],
    ["Working-day basis", String(data.divisor ?? "—")],
    ["Paid days", String(data.paidDays ?? "—")],
    ["Unpaid leave", String(data.unpaidLeaveDays ?? "—")],
    ["Bank", data.bankLast4 ? `Account ending ${data.bankLast4}` : "—"],
  ];
  rows.forEach((row, index) => {
    doc.text(row[0], 40, 130 + index * 18);
    doc.text(row[1], 180, 130 + index * 18);
  });
  let y = 260;
  doc.text("Earnings and deductions", 40, y);
  const lines = Array.isArray(data.lines) ? data.lines as { name: string; kind: string; amount: number }[] : [];
  const adjustments = Array.isArray(data.adjustments) ? data.adjustments as { kind: string; amount: number; reason: string }[] : [];
  [...lines, ...adjustments.map((item) => ({ name: `Correction: ${item.reason}`, kind: item.kind, amount: item.amount }))].forEach((line) => {
    y += 18;
    if (y > 760) { doc.addPage(); y = 48; }
    doc.text(`${line.name} (${line.kind})`, 40, y);
    doc.text(Number(line.amount).toFixed(2), 460, y);
  });
  y += 28;
  doc.text(`Gross: ${Number(data.gross).toFixed(2)}    Deductions: ${Number(data.totalDeductions).toFixed(2)}    Net: ${Number(data.net).toFixed(2)}`, 40, y);
  y += 20;
  doc.text(String(data.amountWords ?? ""), 40, y);
  y += 20;
  doc.text(`Generated ${companyToday(settings.timezone)}. This is a pay record, not a bank transfer.`, 40, y);
  const buffer = Buffer.from(doc.output("arraybuffer"));
  if (LOCKED.has(String(data.status)) && data.payslipFinal !== true) {
    const version = Number(data.payslipVersion ?? 0) + 1;
    const path = `payslips/${data.employeeId}/${data.period}-v${version}.pdf`;
    try {
      await uploadPrivate(path, buffer, "application/pdf");
      await snap.ref.set({ payslipPath: path, payslipVersion: version, payslipFinal: true }, { merge: true });
    } catch {
      // The downloaded PDF is still generated from the locked payroll record.
    }
  }
  return { filename: `payslip-${data.employeeCode}-${data.period}.pdf`, buffer };
}

export async function payslipLink(actor: SessionUser, recordId: string) {
  const snap = await adminDb().collection("payrollRecords").doc(recordId).get();
  if (!snap.exists) throw new ApiError(404, "Payslip was not found.");
  const data = snap.data() ?? {};
  const own = actor.role === "employee" && actor.employeeId === data.employeeId;
  if (!own && actor.role !== "hr_admin" && actor.role !== "super_admin") throw new ApiError(403, "You cannot open this payslip.");
  if (!data.payslipPath) {
    await payslipPdf(actor, recordId);
  }
  const fresh = await snap.ref.get();
  const path = String(fresh.data()?.payslipPath ?? "");
  if (!path.startsWith(`payslips/${data.employeeId}/`)) throw new ApiError(404, "The stored payslip is not available yet. Download the generated PDF instead.");
  return { url: await signedReadUrl(path) };
}
