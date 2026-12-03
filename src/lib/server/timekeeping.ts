import "server-only";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { punchAttendanceDate, resolveAttendance } from "@/lib/attendance-calc";
import { monthsIntoLeaveYear, openingAllocation } from "@/lib/leave-balance";
import { addDays, companyBusinessDate, companyToday, eachDate, leaveYear, minutesFromClock, weekdayFromDateString, zonedDateTimeToUtc } from "@/lib/time";
import type { CorrectionInput, LeaveInput } from "@/lib/validators";
import type { AttendanceRecord, CompanySettings, Employee, LeaveBalance, SessionUser, Shift } from "@/types";
import { admitLeave } from "@/lib/leave-admission";
import { audit, stageAudit } from "@/lib/server/audit";
import { FaceVerificationService } from "@/lib/server/face-service";
import { ApiError } from "@/lib/server/http";
import { asDate, iso, mapAttendance, mapBalance, mapEmployee, mapLeave, mapShift } from "@/lib/server/mappers";
import { notifyRoles, notifyUser } from "@/lib/server/notify";
import { assignmentsFor, holidayOn, listLeaveTypes, mapHoliday, monthsEmployed, shiftIdOn } from "@/lib/server/policies";
import { requireDevice, getSettings } from "@/lib/server/settings";
import { assertDocument, decodeDataUrl, deleteStoredFile, signedReadUrl, uploadPrivate } from "@/lib/server/storage";

const HR: SessionUser["role"][] = ["super_admin", "hr_admin"];

async function loadShift(employeeId: string, fallbackShiftId: string, date: string, settings: CompanySettings): Promise<Shift> {
  const assigned = await assignmentsFor(employeeId);
  const id = shiftIdOn(assigned, employeeId, date, fallbackShiftId);
  if (id) {
    const snap = await adminDb().collection("shifts").doc(id).get();
    if (snap.exists) return mapShift(snap.id, snap.data() ?? {});
  }
  const off = [0, 1, 2, 3, 4, 5, 6].filter((day) => !settings.workingDays.includes(day));
  return {
    id: "office",
    name: "Office hours",
    code: "OFFICE",
    startTime: settings.officeStart,
    endTime: settings.officeEnd,
    graceMinutes: settings.graceMinutes,
    breakMinutes: 0,
    weeklyOff: off,
    workingDays: settings.workingDays,
    overtimeEligible: false,
    active: true,
  };
}

function expectedToWork(date: string, employee: Employee, shift: Shift, settings: CompanySettings) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  if (!settings.workingDays.includes(weekday)) return false;
  const offs = employee.weeklyOff.length ? employee.weeklyOff : shift.weeklyOff;
  return !offs.includes(weekday);
}

async function finalizeRecord(id: string, settings: CompanySettings, shift: Shift, onWeeklyOff: boolean) {
  const ref = adminDb().collection("attendance").doc(id);
  const snap = await ref.get();
  const data = snap.data();
  const checkIn = asDate(data?.checkInAt);
  if (!checkIn) return;
  const metrics = resolveAttendance({
    shift,
    checkIn,
    checkOut: asDate(data?.checkOutAt),
    timeZone: settings.timezone,
    fullDayMinMinutes: settings.fullDayMinMinutes,
    halfDayMinMinutes: settings.halfDayMinMinutes,
    overtimeAfterMinutes: settings.overtimeAfterMinutes,
    onWeeklyOff,
  });
  await ref.set({
    status: metrics.status,
    lateMinutes: metrics.lateMinutes,
    earlyMinutes: metrics.earlyMinutes,
    workMinutes: metrics.workMinutes,
    overtimeMinutes: metrics.overtimeMinutes,
    openSession: metrics.openSession,
    onWeeklyOff,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

function crossesMidnight(shift: Shift) {
  return minutesFromClock(shift.endTime) <= minutesFromClock(shift.startTime);
}

async function attendanceTarget(employeeId: string, today: string, shift: Shift) {
  const todayRef = adminDb().collection("attendance").doc(`${employeeId}_${today}`);
  const todaySnap = await todayRef.get();
  const overnight = crossesMidnight(shift);
  const yesterday = addDays(today, -1);
  const previousRef = adminDb().collection("attendance").doc(`${employeeId}_${yesterday}`);
  const previousSnap = overnight ? await previousRef.get() : null;
  const previous = previousSnap?.data();
  const date = punchAttendanceDate({
    today,
    yesterday,
    overnight,
    todayHasCheckIn: Boolean(todaySnap.data()?.checkInAt),
    yesterdayStillOpen: Boolean(previous?.checkInAt && !previous.checkOutAt),
  });
  if (date === yesterday) return { ref: previousRef, date: yesterday, data: previous };
  return { ref: todayRef, date: today, data: todaySnap.data() };
}

async function findEmployeeByCode(code: string) {
  const snap = await adminDb().collection("employees").where("employeeCode", "==", code.trim().toUpperCase()).limit(1).get();
  if (snap.empty) throw new ApiError(404, "No employee matches that ID.");
  return mapEmployee(snap.docs[0].id, snap.docs[0].data());
}

export async function lookupKiosk(input: { employeeCode: string; deviceKey: string }) {
  const settings = await getSettings();
  if (!settings.attendanceDevice.allowKiosk) throw new ApiError(403, "Kiosk attendance is turned off in company settings.");
  await requireDevice(input.deviceKey);
  const employee = await findEmployeeByCode(input.employeeCode);
  if (employee.status !== "active") throw new ApiError(403, "This employee profile is not active.");
  const today = companyBusinessDate(settings.timezone, settings.dayBoundary);
  const shift = await loadShift(employee.id, employee.shiftId, today, settings);
  const target = await attendanceTarget(employee.id, today, shift);
  const record = target.data ? mapAttendance(target.ref.id, target.data) : null;
  const nextAction = !record?.checkInAt ? "check_in" : !record.checkOutAt ? "check_out" : "completed";
  const [department, designation, shiftSnap] = await Promise.all([
    adminDb().collection("departments").doc(employee.departmentId).get(),
    adminDb().collection("designations").doc(employee.designationId).get(),
    adminDb().collection("shifts").doc(shift.id).get(),
  ]);
  return {
    serverTime: new Date().toISOString(),
    timezone: settings.timezone,
    companyName: settings.companyName,
    logoURL: settings.logoURL,
    requireSelfie: settings.attendanceDevice.requireSelfie,
    requireFacePresence: settings.attendanceDevice.requireFacePresence,
    manualFallback: settings.attendanceDevice.manualVerificationFallback,
    verification: FaceVerificationService.status(),
    employee: {
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      photoURL: employee.photoURL,
      departmentName: String(department.data()?.name ?? "—"),
      designationName: String(designation.data()?.name ?? "—"),
      shiftName: String(shiftSnap.data()?.name ?? "—"),
    },
    today: record ? { checkInAt: record.checkInAt, checkOutAt: record.checkOutAt } : null,
    nextAction,
  };
}

async function discardUnreferencedEvidence(actor: SessionUser, ref: FirebaseFirestore.DocumentReference, path: string) {
  const snap = await ref.get();
  const data = snap.data() ?? {};
  if (data.checkInPhotoPath === path || data.checkOutPhotoPath === path) return;
  try {
    await deleteStoredFile(path);
  } catch {
    await audit(actor, {
      action: "attendance.evidence_cleanup_failed",
      entity: "attendance",
      entityId: ref.id,
      summary: "A selfie from an unfinished punch could not be removed. The attendance record does not reference it.",
      result: "failure",
    }).catch(() => undefined);
  }
}

export async function punchKiosk(actor: SessionUser, input: {
  employeeCode: string;
  deviceKey: string;
  imageBase64: string;
  expectedAction: "check_in" | "check_out";
  requestId?: string;
}) {
  const settings = await getSettings();
  if (!settings.attendanceDevice.allowKiosk) throw new ApiError(403, "Kiosk attendance is turned off in company settings.");
  const device = await requireDevice(input.deviceKey);
  const employee = await findEmployeeByCode(input.employeeCode);
  if (employee.status !== "active") throw new ApiError(403, "This employee profile is not active.");
  const today = companyBusinessDate(settings.timezone, settings.dayBoundary);
  const shift = await loadShift(employee.id, employee.shiftId, today, settings);
  const target = await attendanceTarget(employee.id, today, shift);
  const date = target.date;
  const onWeeklyOff = !expectedToWork(date, employee, shift, settings);
  const current = target.data;
  if (input.requestId && current?.punchRequestId === input.requestId) {
    const saved = mapAttendance(target.ref.id, current);
    return { action: saved.checkOutAt ? "check_out" as const : "check_in" as const, record: saved, verification: saved.verification, serverTime: saved.checkOutAt ?? saved.checkInAt };
  }
  if (current?.checkInAt && current.checkOutAt) throw new ApiError(409, "Today's attendance is already complete. A duplicate punch was blocked.");
  if (current?.checkInAt && input.expectedAction === "check_in") throw new ApiError(409, "This employee is already checked in.");
  if (!current?.checkInAt && input.expectedAction === "check_out") throw new ApiError(409, "Check-in has to happen before check-out.");
  const image = input.imageBase64 ? decodeDataUrl(input.imageBase64) : null;
  if (settings.attendanceDevice.requireSelfie && !image) throw new ApiError(400, "A live selfie is required before attendance can be recorded.");

  let verification = {
    provider: "none",
    identityMatched: null as boolean | null,
    livenessPassed: null as boolean | null,
    score: null as number | null,
    detail: "No selfie was captured.",
  };
  let photo: { path: string; url: string } | null = null;
  if (image) {
    verification = await FaceVerificationService.verifyFace({
      selfie: image.buffer,
      contentType: image.contentType,
      referenceUrl: employee.photoURL,
    });
    if (verification.identityMatched === false || verification.livenessPassed === false) {
      await audit(actor, {
        action: "attendance.rejected",
        entity: "employees",
        entityId: employee.id,
        summary: `${employee.employeeCode} was not recorded: ${verification.detail}`,
      });
      throw new ApiError(403, verification.detail);
    }
    const folder = input.expectedAction === "check_in" ? "check-in" : "check-out";
    const path = `attendance-evidence/${employee.id}/${date}/${folder}/${Date.now()}.jpg`;
    await uploadPrivate(path, image.buffer, image.contentType);
    photo = { path, url: "" };
  }
  const evidenceStatus = verification.identityMatched === true && verification.livenessPassed === true
    ? "face_verified"
    : photo ? "unverified" : "none";

  const ref = target.ref;
  let outcome: { action: "check_in" | "check_out"; replay: boolean };
  try {
    outcome = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data();
    if (input.requestId && data?.punchRequestId === input.requestId) {
      return { action: data.checkOutAt ? "check_out" as const : "check_in" as const, replay: true };
    }
    const base = {
      employeeId: employee.id,
      authUid: employee.authUid,
      employeeCode: employee.employeeCode,
      employeeName: employee.fullName,
      departmentId: employee.departmentId,
      shiftId: shift.id === "office" ? employee.shiftId : shift.id,
      date,
      deviceId: device.id,
      onWeeklyOff,
    };
    if (!snap.exists || !data?.checkInAt) {
      if (input.expectedAction !== "check_in") throw new ApiError(409, "Check-in has to happen before check-out.");
      tx.set(ref, {
        ...base,
        checkInAt: FieldValue.serverTimestamp(),
        checkOutAt: null,
        checkInPhotoURL: photo?.url ?? "",
        checkInPhotoPath: photo?.path ?? "",
        checkOutPhotoURL: "",
        checkOutPhotoPath: "",
        checkInVerificationStatus: evidenceStatus,
        checkOutVerificationStatus: "none",
        openSession: true,
        source: "kiosk",
        verification,
        correction: null,
        punchRequestId: input.requestId || "",
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { action: "check_in" as const, replay: false };
    }
    if (!data.checkOutAt) {
      if (input.expectedAction !== "check_out") throw new ApiError(409, "This employee is already checked in.");
      tx.update(ref, {
        checkOutAt: FieldValue.serverTimestamp(),
        checkOutPhotoURL: photo?.url ?? "",
        checkOutPhotoPath: photo?.path ?? "",
        checkOutVerification: verification,
        checkOutVerificationStatus: evidenceStatus,
        openSession: false,
        punchRequestId: input.requestId || "",
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { action: "check_out" as const, replay: false };
    }
    throw new ApiError(409, "Today's attendance is already complete. A duplicate punch was blocked.");
    });
  } catch (error) {
    if (photo?.path) await discardUnreferencedEvidence(actor, ref, photo.path);
    throw error;
  }
  const action = outcome.action;
  if (photo?.path) await discardUnreferencedEvidence(actor, ref, photo.path);
  if (outcome.replay) {
    const saved = mapAttendance(ref.id, (await ref.get()).data() ?? {});
    return { action, record: saved, verification, serverTime: saved.checkOutAt ?? saved.checkInAt };
  }

  await finalizeRecord(ref.id, settings, shift, onWeeklyOff);
  const saved = mapAttendance(ref.id, (await ref.get()).data() ?? {});
  await notifyUser(employee.authUid, {
    title: action === "check_in" ? "Checked in" : "Checked out",
    body: action === "check_in"
      ? `Your check-in on ${date} was recorded.`
      : `Your check-out on ${date} was recorded.`,
    type: "attendance",
    href: "/employee/attendance",
    dedupeKey: `attendance:${ref.id}:${action}`,
  }).catch(() => undefined);
  if (action === "check_in" && saved.lateMinutes > 0) {
    await notifyUser(employee.authUid, {
      title: "Late arrival",
      body: `You arrived ${saved.lateMinutes} minutes after the grace period on ${date}.`,
      type: "late",
      href: "/employee/attendance",
      dedupeKey: `attendance:${ref.id}:late`,
    }).catch(() => undefined);
  }
  await audit(actor, {
    action: action === "check_in" ? "attendance.check_in" : "attendance.check_out",
    entity: "attendance",
    entityId: ref.id,
    summary: `${employee.fullName} ${action === "check_in" ? "checked in" : "checked out"} at ${device.name}.`,
  });
  const deviceRef = adminDb().collection("kioskDevices").doc(device.id);
  const deviceSnap = await deviceRef.get();
  const previous = Array.isArray(deviceSnap.data()?.activity) ? deviceSnap.data()?.activity as unknown[] : [];
  await deviceRef.set({
    lastEvent: `${employee.employeeCode} ${action === "check_in" ? "checked in" : "checked out"}`,
    activity: [{ at: new Date().toISOString(), employeeCode: employee.employeeCode, action }, ...previous].slice(0, 20),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return { action, record: saved, verification, serverTime: saved.checkOutAt ?? saved.checkInAt };
}

export async function listAttendance(actor: SessionUser, url: URL) {
  const settings = await getSettings();
  const date = url.searchParams.get("date") || "";
  const from = url.searchParams.get("from") || date || companyToday(settings.timezone);
  const to = url.searchParams.get("to") || date || from;
  if (from > to) throw new ApiError(400, "Choose a valid date range.");
  let employeeId = url.searchParams.get("employeeId") || "";
  if (actor.role === "employee") {
    if (!actor.employeeId) throw new ApiError(403, "No employee profile is linked to this login.");
    employeeId = actor.employeeId;
  }
  const departmentId = url.searchParams.get("departmentId") || "";
  const status = url.searchParams.get("status") || "";
  const snap = employeeId
    ? await adminDb().collection("attendance").where("employeeId", "==", employeeId).get()
    : await adminDb().collection("attendance").where("date", ">=", from).where("date", "<=", to).get();
  let items = snap.docs.map((doc) => mapAttendance(doc.id, doc.data()));
  if (employeeId) items = items.filter((item) => item.date >= from && item.date <= to);
  if (departmentId) items = items.filter((item) => item.departmentId === departmentId);
  if (status) items = items.filter((item) => item.status === status);
  items.sort((a, b) => b.date.localeCompare(a.date) || (b.checkInAt ?? "").localeCompare(a.checkInAt ?? ""));
  return { items: items.slice(0, 500), timezone: settings.timezone, from, to };
}

export async function correctAttendance(actor: SessionUser, input: CorrectionInput) {
  if (!input.checkIn && !input.checkOut && !input.status) throw new ApiError(400, "Enter a time or choose a status.");
  const settings = await getSettings();
  const employeeSnap = await adminDb().collection("employees").doc(input.employeeId).get();
  if (!employeeSnap.exists) throw new ApiError(404, "Employee was not found.");
  const employee = mapEmployee(employeeSnap.id, employeeSnap.data() ?? {});
  const shift = await loadShift(employee.id, employee.shiftId, input.date, settings);
  const onWeeklyOff = !expectedToWork(input.date, employee, shift, settings);
  const checkIn = input.checkIn ? zonedDateTimeToUtc(input.date, input.checkIn, settings.timezone) : null;
  let checkOut = input.checkOut ? zonedDateTimeToUtc(input.date, input.checkOut, settings.timezone) : null;
  if (checkIn && checkOut && checkOut <= checkIn) checkOut = zonedDateTimeToUtc(addDays(input.date, 1), input.checkOut, settings.timezone);
  if (checkIn && checkOut && checkOut <= checkIn) throw new ApiError(400, "Check-out must be after check-in.");

  const ref = adminDb().collection("attendance").doc(`${employee.id}_${input.date}`);
  const existing = await ref.get();
  const previous = existing.data();
  const checkInAt = checkIn ? Timestamp.fromDate(checkIn) : previous?.checkInAt ?? null;
  const checkOutAt = input.checkOut ? (checkOut ? Timestamp.fromDate(checkOut) : null) : previous?.checkOutAt ?? null;
  await ref.set({
    employeeId: employee.id,
    authUid: employee.authUid,
    employeeCode: employee.employeeCode,
    employeeName: employee.fullName,
    departmentId: employee.departmentId,
    shiftId: shift.id === "office" ? String(previous?.shiftId || employee.shiftId) : shift.id,
    date: input.date,
    checkInAt,
    checkOutAt,
    checkInPhotoURL: existing.data()?.checkInPhotoURL ?? "",
    checkOutPhotoURL: existing.data()?.checkOutPhotoURL ?? "",
    openSession: Boolean(checkInAt) && !checkOutAt,
    onWeeklyOff,
    source: previous?.source === "kiosk" ? "kiosk" : "manual",
    ...(previous?.verification ? {} : {
      verification: {
        provider: "manual",
        identityMatched: null,
        livenessPassed: null,
        score: null,
        detail: "Entered by HR as a manual correction. This is not a biometric verification.",
      },
    }),
    correction: {
      by: actor.uid,
      byName: actor.displayName,
      reason: input.reason,
      at: Timestamp.now(),
    },
    createdAt: existing.data()?.createdAt ?? FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await finalizeRecord(ref.id, settings, shift, onWeeklyOff);
  await ref.set({
    status: input.status || (await ref.get()).data()?.status,
    statusOverride: Boolean(input.status),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  const after = (await ref.get()).data() ?? {};
  await adminDb().collection("attendanceCorrections").add({
    attendanceId: ref.id,
    employeeId: employee.id,
    date: input.date,
    actorUid: actor.uid,
    actorName: actor.displayName,
    reason: input.reason,
    note: input.note ?? "",
    before: {
      checkInAt: previous?.checkInAt ?? null,
      checkOutAt: previous?.checkOutAt ?? null,
      status: previous?.status ?? null,
      verification: previous?.verification ?? null,
    },
    after: {
      checkInAt: after.checkInAt ?? null,
      checkOutAt: after.checkOutAt ?? null,
      status: after.status ?? null,
    },
    createdAt: FieldValue.serverTimestamp(),
  });
  await notifyUser(employee.authUid, {
    title: "Attendance corrected",
    body: `HR updated your attendance for ${input.date}. ${input.reason}`,
    type: "attendance",
    href: "/employee/attendance",
  });
  await audit(actor, {
    action: "attendance.correct",
    entity: "attendance",
    entityId: ref.id,
    summary: `Corrected ${employee.fullName} on ${input.date}: ${input.reason}`,
    reason: input.reason,
    before: { status: previous?.status ?? "", checkInAt: iso(previous?.checkInAt), checkOutAt: iso(previous?.checkOutAt) },
    after: { status: after.status ?? "", checkInAt: iso(after.checkInAt), checkOutAt: iso(after.checkOutAt) },
  });
  return { record: mapAttendance(ref.id, (await ref.get()).data() ?? {}) };
}

async function ensureBalance(employeeId: string, settings: CompanySettings): Promise<LeaveBalance> {
  const year = leaveYear(settings.timezone, settings.leaveYearStart);
  const ref = adminDb().collection("leaveBalances").doc(employeeId);
  const snap = await ref.get();
  const current = mapBalance(employeeId, snap.data(), year);
  const types = await listLeaveTypes();
  const months = monthsIntoLeaveYear(companyToday(settings.timezone), settings.leaveYearStart);
  const extra = Object.fromEntries(types.filter((type) => !["casual", "sick", "earned", "unpaid"].includes(type.code)).map((type) => [type.code, { allocated: current.year === year && current.extra[type.code] ? current.extra[type.code].allocated : openingAllocation({ annualAllowance: type.annualAllowance, accrual: type.accrual, carryForwardLimit: type.carryForwardLimit, unused: 0, monthsIntoYear: months }), used: current.year === year ? current.extra[type.code]?.used ?? 0 : 0 }]));
  if (snap.exists && current.year === year) {
    const missing = Object.keys(extra).filter((code) => !current.extra[code]);
    if (missing.length) {
      await ref.set({ extra: { ...current.extra, ...Object.fromEntries(missing.map((code) => [code, extra[code]])) }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return mapBalance(employeeId, { ...snap.data(), extra: { ...current.extra, ...Object.fromEntries(missing.map((code) => [code, extra[code]])) } }, year);
    }
    return current;
  }
  const unusedOf = (code: string) => {
    if (!snap.exists || current.year === year) return 0;
    const bucket = code === "casual" || code === "sick" || code === "earned" || code === "unpaid" ? current[code] : current.extra[code];
    return Math.max(0, (bucket?.allocated ?? 0) - (bucket?.used ?? 0));
  };
  const grant = (code: string, fallback: number) => {
    const type = types.find((item) => item.code === code);
    if (!type) return fallback;
    return openingAllocation({ annualAllowance: type.annualAllowance, accrual: type.accrual, carryForwardLimit: type.carryForwardLimit, unused: unusedOf(code), monthsIntoYear: months });
  };
  const reset = {
    year,
    casual: { allocated: grant("casual", settings.leavePolicy.casual), used: 0 },
    sick: { allocated: grant("sick", settings.leavePolicy.sick), used: 0 },
    earned: { allocated: grant("earned", settings.leavePolicy.earned), used: 0 },
    unpaid: { allocated: grant("unpaid", settings.leavePolicy.unpaid), used: 0 },
    extra: Object.fromEntries(Object.entries(extra).map(([code, bucket]) => {
      const type = types.find((item) => item.code === code);
      const allocated = type ? openingAllocation({ annualAllowance: type.annualAllowance, accrual: type.accrual, carryForwardLimit: type.carryForwardLimit, unused: unusedOf(code), monthsIntoYear: months }) : bucket.allocated;
      return [code, { allocated, used: 0 }];
    })),
    updatedAt: FieldValue.serverTimestamp(),
  };
  await ref.set(reset, { merge: true });
  return mapBalance(employeeId, reset, year);
}

function balanceBucket(balance: LeaveBalance, type: string) {
  if (type === "casual" || type === "sick" || type === "earned" || type === "unpaid") return balance[type];
  return balance.extra[type] ?? { allocated: 0, used: 0 };
}

function remaining(balance: LeaveBalance, type: string) {
  const bucket = balanceBucket(balance, type);
  return bucket.allocated - bucket.used;
}

function balanceWrite(type: string, balance: LeaveBalance, used: number) {
  const next = { allocated: balanceBucket(balance, type).allocated, used };
  if (type === "casual" || type === "sick" || type === "earned" || type === "unpaid") {
    return { [type]: next, updatedAt: FieldValue.serverTimestamp() };
  }
  return { extra: { ...balance.extra, [type]: next }, updatedAt: FieldValue.serverTimestamp() };
}

export async function listLeaves(actor: SessionUser, url: URL) {
  const status = url.searchParams.get("status") || "";
  let employeeId = url.searchParams.get("employeeId") || "";
  if (actor.role === "employee") {
    if (!actor.employeeId) throw new ApiError(403, "No employee profile is linked to this login.");
    employeeId = actor.employeeId;
  }
  const snap = employeeId
    ? await adminDb().collection("leaveApplications").where("employeeId", "==", employeeId).get()
    : await adminDb().collection("leaveApplications").get();
  const all = snap.docs.map((doc) => mapLeave(doc.id, doc.data()));
  const settings = await getSettings();
  const today = companyToday(settings.timezone);
  const departmentSnap = await adminDb().collection("departments").get();
  const departmentNames = new Map(departmentSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "Unassigned")]));
  const byType = new Map<string, number>();
  const byDepartment = new Map<string, number>();
  all.forEach((item) => {
    byType.set(item.type, (byType.get(item.type) ?? 0) + 1);
    const name = departmentNames.get(item.departmentId) ?? "Unassigned";
    byDepartment.set(name, (byDepartment.get(name) ?? 0) + 1);
  });
  const summary = {
    total: all.length,
    pending: all.filter((item) => item.status === "pending").length,
    infoRequested: all.filter((item) => item.status === "info_requested").length,
    approved: all.filter((item) => item.status === "approved").length,
    rejected: all.filter((item) => item.status === "rejected").length,
    cancelled: all.filter((item) => item.status === "cancelled").length,
    onLeave: all.filter((item) => item.status === "approved" && item.startDate <= today && today <= item.endDate).length,
    upcoming: all.filter((item) => item.status === "approved" && item.startDate > today).length,
    byType: [...byType.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    byDepartment: [...byDepartment.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 6),
  };
  const items = (status ? all.filter((item) => item.status === status) : all).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const events = all.filter((item) => item.status === "approved" || item.status === "pending" || item.status === "info_requested").map((item) => ({
    id: item.id,
    employeeName: item.employeeName,
    type: item.type,
    startDate: item.startDate,
    endDate: item.endDate,
    status: item.status,
  }));
  const balances = actor.role === "employee" && actor.employeeId ? await ensureBalance(actor.employeeId, settings) : null;
  return { items, balances, summary, events, types: actor.role === "employee" ? await listLeaveTypes() : undefined };
}

export async function applyLeave(actor: SessionUser, input: LeaveInput) {
  const employeeId = actor.role === "employee" ? actor.employeeId : input.employeeId;
  if (!employeeId) throw new ApiError(400, "Choose an employee.");
  if (actor.role === "employee" && input.employeeId && input.employeeId !== actor.employeeId) {
    throw new ApiError(403, "You can only apply for your own leave.");
  }
  if (input.endDate < input.startDate) throw new ApiError(400, "The end date cannot be before the start date.");
  const employeeSnap = await adminDb().collection("employees").doc(employeeId).get();
  if (!employeeSnap.exists) throw new ApiError(404, "Employee was not found.");
  const employee = mapEmployee(employeeSnap.id, employeeSnap.data() ?? {});
  if (employee.status !== "active") throw new ApiError(403, "Leave can only be recorded for an active employee.");
  const settings = await getSettings();
  const shift = await loadShift(employee.id, employee.shiftId, input.startDate, settings);
  const policy = (await listLeaveTypes()).find((item) => item.code === input.type && item.active);
  if (!policy) throw new ApiError(400, "That leave type is not available.");
  const halfSession = input.halfSession === "first" || input.halfSession === "second" ? input.halfSession : input.halfDay ? "first" : "full";
  if (halfSession !== "full" && !policy.halfDayAllowed) throw new ApiError(400, "This leave type does not allow a half day.");
  if (policy.departmentIds.length && !policy.departmentIds.includes(employee.departmentId)) throw new ApiError(403, "This leave type is not open to your department.");
  if (policy.employmentTypes.length && !policy.employmentTypes.includes(employee.employmentType)) throw new ApiError(403, "This leave type is not open to your employment type.");
  if (policy.minTenureMonths && monthsEmployed(employee.joiningDate, companyToday(settings.timezone)) < policy.minTenureMonths) {
    throw new ApiError(403, `This leave type needs ${policy.minTenureMonths} months of service.`);
  }
  const holidaySnap = await adminDb().collection("holidays").get();
  const holidays = holidaySnap.docs.map((doc) => mapHoliday(doc.id, doc.data()));
  const assigned = employee.weeklyOff.length ? [] : await assignmentsFor(employee.id);
  const weeklyOffForShift = new Map<string, number[]>();
  const companyOff = [0, 1, 2, 3, 4, 5, 6].filter((day) => !settings.workingDays.includes(day));
  let days = 0;
  for (const date of eachDate(input.startDate, input.endDate)) {
    let offs = employee.weeklyOff;
    if (!offs.length) {
      const shiftId = shiftIdOn(assigned, employee.id, date, employee.shiftId) || shift.id;
      let weekly = weeklyOffForShift.get(shiftId);
      if (!weekly) {
        const dated = await loadShift(employee.id, employee.shiftId, date, settings);
        weekly = dated.weeklyOff;
        weeklyOffForShift.set(dated.id, weekly);
      }
      offs = weekly;
    }
    const closed = new Set([...offs, ...companyOff]);
    if (closed.has(weekdayFromDateString(date)) || holidayOn(holidays, employee.departmentId, date)) continue;
    days += 1;
  }
  if (days < 1) throw new ApiError(400, "That range only covers weekly offs, holidays, or non-working days.");
  if (halfSession !== "full") {
    if (input.startDate !== input.endDate) throw new ApiError(400, "A half day must start and end on the same date.");
    days = 0.5;
  }
  if (days > policy.maxConsecutiveDays) throw new ApiError(400, `This leave type allows at most ${policy.maxConsecutiveDays} consecutive days.`);

  await ensureBalance(employeeId, settings);
  const year = leaveYear(settings.timezone, settings.leaveYearStart);
  const gateRef = adminDb().collection("leaveGates").doc(employeeId);
  const balanceRef = adminDb().collection("leaveBalances").doc(employeeId);
  const saved = await adminDb().runTransaction(async (tx) => {
    const [gateSnap, balanceSnap, existing] = await Promise.all([
      tx.get(gateRef),
      tx.get(balanceRef),
      tx.get(adminDb().collection("leaveApplications").where("employeeId", "==", employeeId)),
    ]);
    const open = existing.docs.map((doc) => {
      const leave = mapLeave(doc.id, doc.data());
      return { ...leave, clientRequestId: String(doc.data().clientRequestId ?? "") };
    });
    const decision = admitLeave(open, {
      employeeId,
      type: input.type,
      startDate: input.startDate,
      endDate: input.endDate,
      days,
      paid: policy.paid,
      clientRequestId: input.clientRequestId,
      remaining: remaining(mapBalance(employeeId, balanceSnap.data(), year), input.type),
    });
    if (!decision.ok) throw new ApiError(409, decision.message);
    if (decision.replayId) return { id: decision.replayId, days: decision.replayDays ?? days, created: false };
    const ref = adminDb().collection("leaveApplications").doc();
    tx.set(ref, {
      employeeId,
      authUid: employee.authUid,
      employeeName: employee.fullName,
      employeeCode: employee.employeeCode,
      departmentId: employee.departmentId,
      type: input.type,
      startDate: input.startDate,
      endDate: input.endDate,
      days,
      halfDay: halfSession !== "full",
      halfSession,
      deductsBalance: policy.paid,
      documentRequired: policy.documentRequired,
      reason: input.reason,
      clientRequestId: input.clientRequestId,
      attachmentName: "",
      status: "pending",
      reviewerId: "",
      reviewerName: "",
      reviewerNote: "",
      reviewedAt: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    tx.set(gateRef, { revision: Number(gateSnap.data()?.revision ?? 0) + 1, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    stageAudit(tx, actor, { action: "leave.apply", entity: "leaveApplications", entityId: ref.id, summary: `${employee.fullName} applied for leave.` });
    return { id: ref.id, days, created: true };
  });
  if (!saved.created) return { id: saved.id, days: saved.days };
  await notifyRoles(HR, {
    title: "Leave request",
    body: `${employee.fullName} requested ${days} day(s) of ${input.type.replace("_", " ")} leave.`,
    type: "leave",
    href: "/admin/leaves",
    dedupeKey: `leave-request:${saved.id}`,
  }).catch(() => undefined);
  return { id: saved.id, days: saved.days };
}

export async function attachLeaveFile(actor: SessionUser, id: string, file: { buffer: Buffer; contentType: string; name: string }) {
  if (actor.role !== "employee" || !actor.employeeId) throw new ApiError(403, "Only the employee can attach a file to their own request.");
  const ref = adminDb().collection("leaveApplications").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Leave request was not found.");
  const leave = mapLeave(snap.id, snap.data() ?? {});
  if (leave.employeeId !== actor.employeeId) throw new ApiError(403, "You can only attach a file to your own request.");
  if (leave.status !== "pending") throw new ApiError(409, "Files can only be added while the request is pending.");
  const storedType = assertDocument(file.buffer, file.contentType);
  const cleanName = file.name.replace(/[^\w.\- ]+/g, "").slice(0, 80) || "supporting-document";
  const path = `employee-documents/${actor.employeeId}/leave-${id}-${cleanName}`;
  await uploadPrivate(path, file.buffer, storedType);
  await ref.set({ attachmentPath: path, attachmentName: cleanName, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, { action: "leave.attachment", entity: "leaveApplications", entityId: id, summary: "Added a supporting document to a leave request." });
  return { name: cleanName };
}

export async function openLeaveFile(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("leaveApplications").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Leave request was not found.");
  const leave = mapLeave(snap.id, snap.data() ?? {});
  const hr = actor.role === "super_admin" || actor.role === "hr_admin";
  if (!hr && actor.employeeId !== leave.employeeId) throw new ApiError(403, "You can only open your own leave document.");
  const path = String(snap.data()?.attachmentPath ?? "");
  if (!path.startsWith(`employee-documents/${leave.employeeId}/`) || path.includes("..")) throw new ApiError(404, "This request has no supporting document.");
  return { url: await signedReadUrl(path), name: leave.attachmentName || "document" };
}

export async function decideLeave(actor: SessionUser, id: string, input: { status: "approved" | "rejected" | "cancelled" | "info_requested"; reviewerNote: string }) {
  const ref = adminDb().collection("leaveApplications").doc(id);
  const settings = await getSettings();
  const today = companyToday(settings.timezone);
  let previousStatus = "";
  let changed = false;
  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ApiError(404, "Leave request was not found.");
    const data = snap.data() ?? {};
    const leave = mapLeave(snap.id, data);
    previousStatus = leave.status;
    if ((input.status === "approved" || input.status === "rejected" || input.status === "cancelled") && leave.status === input.status) {
      changed = false;
      return;
    }
    changed = true;
    const history = [...leave.history, { action: input.status, byName: actor.displayName, note: input.reviewerNote, at: new Date().toISOString() }];
    const deducts = data.deductsBalance === true || (data.deductsBalance == null && leave.type !== "unpaid");
    if (actor.employeeId && actor.employeeId === leave.employeeId && input.status !== "cancelled") {
      throw new ApiError(403, "You cannot review your own leave request.");
    }
    if (input.status === "cancelled") {
      const own = actor.role === "employee" && actor.employeeId === leave.employeeId;
      const hr = HR.includes(actor.role);
      if (!own && !hr) throw new ApiError(403, "You can only cancel your own request.");
      if (leave.status === "pending" || leave.status === "info_requested") {
        tx.update(ref, { status: "cancelled", history, updatedAt: FieldValue.serverTimestamp() });
        stageAudit(tx, actor, { action: "leave.cancelled", entity: "leaveApplications", entityId: id, summary: `${leave.employeeName}'s leave was cancelled.`, before: { status: previousStatus }, after: { status: "cancelled" } });
        return;
      }
      if (leave.status !== "approved") throw new ApiError(409, "This request can no longer be cancelled.");
      if (own && !settings.employeeCanCancelApproved) throw new ApiError(403, "Approved leave can only be cancelled by HR.");
      if (own && leave.startDate < today) throw new ApiError(409, "Approved leave that has already started has to be cancelled by HR.");
      if (deducts) {
        const balanceRef = adminDb().collection("leaveBalances").doc(leave.employeeId);
        const balanceSnap = await tx.get(balanceRef);
        const balance = mapBalance(leave.employeeId, balanceSnap.data(), leaveYear(settings.timezone, settings.leaveYearStart));
        const bucket = balanceBucket(balance, leave.type);
        tx.set(balanceRef, balanceWrite(leave.type, balance, Math.max(0, bucket.used - leave.days)), { merge: true });
      }
      tx.update(ref, { status: "cancelled", history, updatedAt: FieldValue.serverTimestamp() });
      stageAudit(tx, actor, { action: "leave.cancelled", entity: "leaveApplications", entityId: id, summary: `${leave.employeeName}'s leave was cancelled.`, before: { status: previousStatus }, after: { status: "cancelled" } });
      return;
    }
    if (!HR.includes(actor.role)) throw new ApiError(403, "Only HR can approve or reject leave.");
    if (input.status !== "approved" && input.reviewerNote.trim().length < 3) throw new ApiError(400, "Add a reason for this decision.");
    if (leave.status !== "pending" && leave.status !== "info_requested") throw new ApiError(409, "This request has already been reviewed.");
    if (input.status === "info_requested") {
      tx.update(ref, { status: "info_requested", reviewerNote: input.reviewerNote, history, updatedAt: FieldValue.serverTimestamp() });
      stageAudit(tx, actor, { action: "leave.info_requested", entity: "leaveApplications", entityId: id, summary: `${leave.employeeName}'s leave was info_requested.`, before: { status: previousStatus }, after: { status: "info_requested" } });
      return;
    }
    if (input.status === "approved") {
      if (data.documentRequired === true && !data.attachmentPath) throw new ApiError(400, "This leave type needs a supporting document before it can be approved.");
      if (deducts) {
        const balanceRef = adminDb().collection("leaveBalances").doc(leave.employeeId);
        const balanceSnap = await tx.get(balanceRef);
        const balance = mapBalance(leave.employeeId, balanceSnap.data(), leaveYear(settings.timezone, settings.leaveYearStart));
        if (remaining(balance, leave.type) < leave.days) throw new ApiError(409, "Leave balance is no longer enough to approve this request.");
        const bucket = balanceBucket(balance, leave.type);
        tx.set(balanceRef, balanceWrite(leave.type, balance, bucket.used + leave.days), { merge: true });
      }
    }
    tx.update(ref, {
      status: input.status,
      reviewerId: actor.uid,
      reviewerName: actor.displayName,
      reviewerNote: input.reviewerNote,
      reviewedAt: FieldValue.serverTimestamp(),
      history,
      updatedAt: FieldValue.serverTimestamp(),
    });
    stageAudit(tx, actor, { action: `leave.${input.status}`, entity: "leaveApplications", entityId: id, summary: `${leave.employeeName}'s leave was ${input.status}.`, before: { status: previousStatus }, after: { status: input.status } });
  });

  const saved = mapLeave(id, (await ref.get()).data() ?? {});
  if (!changed) return { leave: saved };
  await notifyUser(saved.authUid, {
    title: saved.status === "approved" ? "Leave approved" : saved.status === "rejected" ? "Leave rejected" : saved.status === "info_requested" ? "Leave needs more information" : "Leave cancelled",
    body: `Your leave from ${saved.startDate} to ${saved.endDate} is ${saved.status}.`,
    type: "leave",
    href: "/employee/leaves",
    dedupeKey: `leave-decision:${id}:${saved.status}`,
  }).catch(() => undefined);
  return { leave: saved };
}

export type { AttendanceRecord };
