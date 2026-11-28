import "server-only";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { resolveAttendance } from "@/lib/attendance-calc";
import { addDays, companyToday, companyYear, countBusinessDays, minutesFromClock, zonedDateTimeToUtc } from "@/lib/time";
import type { CorrectionInput, LeaveInput } from "@/lib/validators";
import type { AttendanceRecord, CompanySettings, Employee, LeaveBalance, SessionUser, Shift } from "@/types";
import { audit } from "@/lib/server/audit";
import { FaceVerificationService } from "@/lib/server/face-service";
import { ApiError } from "@/lib/server/http";
import { asDate, mapAttendance, mapBalance, mapEmployee, mapLeave, mapShift } from "@/lib/server/mappers";
import { notifyRoles, notifyUser } from "@/lib/server/notify";
import { requireDevice, getSettings } from "@/lib/server/settings";
import { assertDocument, decodeDataUrl, signedReadUrl, uploadPrivate } from "@/lib/server/storage";

const HR: SessionUser["role"][] = ["super_admin", "hr_admin"];

async function loadShift(id: string, settings: CompanySettings): Promise<Shift> {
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
  if (todaySnap.data()?.checkInAt) return { ref: todayRef, date: today, data: todaySnap.data() };
  if (crossesMidnight(shift)) {
    const yesterday = addDays(today, -1);
    const previousRef = adminDb().collection("attendance").doc(`${employeeId}_${yesterday}`);
    const previousSnap = await previousRef.get();
    const previous = previousSnap.data();
    if (previous?.checkInAt && !previous.checkOutAt) return { ref: previousRef, date: yesterday, data: previous };
  }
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
  const device = await requireDevice(input.deviceKey);
  const employee = await findEmployeeByCode(input.employeeCode);
  if (employee.status !== "active") throw new ApiError(403, "This employee profile is not active.");
  const today = companyToday(settings.timezone);
  const shift = await loadShift(employee.shiftId, settings);
  const target = await attendanceTarget(employee.id, today, shift);
  const record = target.data ? mapAttendance(target.ref.id, target.data) : null;
  const nextAction = !record?.checkInAt ? "check_in" : !record.checkOutAt ? "check_out" : "completed";
  const [department, designation, shiftSnap] = await Promise.all([
    adminDb().collection("departments").doc(employee.departmentId).get(),
    adminDb().collection("designations").doc(employee.designationId).get(),
    adminDb().collection("shifts").doc(employee.shiftId).get(),
  ]);
  return {
    device,
    serverTime: new Date().toISOString(),
    timezone: settings.timezone,
    companyName: settings.companyName,
    logoURL: settings.logoURL,
    requireSelfie: settings.attendanceDevice.requireSelfie,
    requireFacePresence: settings.attendanceDevice.requireFacePresence,
    manualFallback: settings.attendanceDevice.manualVerificationFallback,
    verification: FaceVerificationService.status(),
    employee: {
      id: employee.id,
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      photoURL: employee.photoURL,
      departmentName: String(department.data()?.name ?? "—"),
      designationName: String(designation.data()?.name ?? "—"),
      shiftName: String(shiftSnap.data()?.name ?? "—"),
    },
    today: record,
    nextAction,
  };
}

export async function punchKiosk(actor: SessionUser, input: {
  employeeCode: string;
  deviceKey: string;
  imageBase64: string;
  expectedAction: "check_in" | "check_out";
}) {
  const settings = await getSettings();
  if (!settings.attendanceDevice.allowKiosk) throw new ApiError(403, "Kiosk attendance is turned off in company settings.");
  const device = await requireDevice(input.deviceKey);
  const employee = await findEmployeeByCode(input.employeeCode);
  if (employee.status !== "active") throw new ApiError(403, "This employee profile is not active.");
  const shift = await loadShift(employee.shiftId, settings);
  const today = companyToday(settings.timezone);
  const target = await attendanceTarget(employee.id, today, shift);
  const date = target.date;
  const onWeeklyOff = !expectedToWork(date, employee, shift, settings);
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
  const action = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data();
    const base = {
      employeeId: employee.id,
      authUid: employee.authUid,
      employeeCode: employee.employeeCode,
      employeeName: employee.fullName,
      departmentId: employee.departmentId,
      shiftId: employee.shiftId,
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
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return "check_in" as const;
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
        updatedAt: FieldValue.serverTimestamp(),
      });
      return "check_out" as const;
    }
    throw new ApiError(409, "Today's attendance is already complete. A duplicate punch was blocked.");
  });

  await finalizeRecord(ref.id, settings, shift, onWeeklyOff);
  const saved = mapAttendance(ref.id, (await ref.get()).data() ?? {});
  await notifyUser(employee.authUid, {
    title: action === "check_in" ? "Checked in" : "Checked out",
    body: action === "check_in"
      ? `Your check-in on ${date} was recorded.`
      : `Your check-out on ${date} was recorded.`,
    type: "attendance",
    href: "/employee/attendance",
  });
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
  const shift = await loadShift(employee.shiftId, settings);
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
    shiftId: employee.shiftId,
    date: input.date,
    checkInAt,
    checkOutAt,
    checkInPhotoURL: existing.data()?.checkInPhotoURL ?? "",
    checkOutPhotoURL: existing.data()?.checkOutPhotoURL ?? "",
    openSession: Boolean(checkInAt) && !checkOutAt,
    onWeeklyOff,
    source: "manual",
    verification: {
      provider: "manual",
      identityMatched: null,
      livenessPassed: null,
      score: null,
      detail: "Entered by HR as a manual correction. This is not a biometric verification.",
    },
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
  if (input.status) {
    await ref.set({ status: input.status, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }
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
  await audit(actor, { action: "attendance.correct", entity: "attendance", entityId: ref.id, summary: `Corrected ${employee.fullName} on ${input.date}: ${input.reason}` });
  return { record: mapAttendance(ref.id, (await ref.get()).data() ?? {}) };
}

async function ensureBalance(employeeId: string, settings: CompanySettings): Promise<LeaveBalance> {
  const year = companyYear(settings.timezone);
  const ref = adminDb().collection("leaveBalances").doc(employeeId);
  const snap = await ref.get();
  const current = mapBalance(employeeId, snap.data(), year);
  if (snap.exists && current.year === year) return current;
  const reset = {
    year,
    casual: { allocated: settings.leavePolicy.casual, used: 0 },
    sick: { allocated: settings.leavePolicy.sick, used: 0 },
    earned: { allocated: settings.leavePolicy.earned, used: 0 },
    unpaid: { allocated: settings.leavePolicy.unpaid, used: 0 },
    updatedAt: FieldValue.serverTimestamp(),
  };
  await ref.set(reset, { merge: true });
  return mapBalance(employeeId, reset, year);
}

function remaining(balance: LeaveBalance, type: LeaveInput["type"]) {
  const bucket = balance[type];
  return bucket.allocated - bucket.used;
}

export async function listLeaves(actor: SessionUser, url: URL) {
  const status = url.searchParams.get("status") || "";
  let employeeId = url.searchParams.get("employeeId") || "";
  if (actor.role === "employee") employeeId = actor.employeeId || "";
  const snap = employeeId
    ? await adminDb().collection("leaveApplications").where("employeeId", "==", employeeId).get()
    : await adminDb().collection("leaveApplications").limit(400).get();
  let items = snap.docs.map((doc) => mapLeave(doc.id, doc.data()));
  if (status) items = items.filter((item) => item.status === status);
  items.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const settings = actor.employeeId ? await getSettings() : null;
  const balances = actor.employeeId && settings ? await ensureBalance(actor.employeeId, settings) : null;
  return { items, balances };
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
  const settings = await getSettings();
  const shift = await loadShift(employee.shiftId, settings);
  const offs = employee.weeklyOff.length ? employee.weeklyOff : shift.weeklyOff;
  let days = countBusinessDays(input.startDate, input.endDate, [...new Set([...offs, ...[0, 1, 2, 3, 4, 5, 6].filter((day) => !settings.workingDays.includes(day))])]);
  if (days < 1) throw new ApiError(400, "That range only covers weekly offs or non-working days.");
  if (input.halfDay) {
    if (input.startDate !== input.endDate) throw new ApiError(400, "A half day must start and end on the same date.");
    days = 0.5;
  }

  const existing = await adminDb().collection("leaveApplications").where("employeeId", "==", employeeId).get();
  const overlap = existing.docs.map((doc) => mapLeave(doc.id, doc.data())).find((leave) =>
    (leave.status === "pending" || leave.status === "approved") &&
    leave.startDate <= input.endDate &&
    input.startDate <= leave.endDate,
  );
  if (overlap) throw new ApiError(409, "This overlaps a pending or approved leave request.");

  const balance = await ensureBalance(employeeId, settings);
  if (input.type !== "unpaid") {
    const reserved = existing.docs
      .map((doc) => mapLeave(doc.id, doc.data()))
      .filter((leave) => leave.status === "pending" && leave.type === input.type)
      .reduce((sum, leave) => sum + leave.days, 0);
    if (remaining(balance, input.type) - reserved < days) {
      throw new ApiError(409, "There is not enough leave balance for this request.");
    }
  }

  const ref = adminDb().collection("leaveApplications").doc();
  await ref.set({
    employeeId,
    authUid: employee.authUid,
    employeeName: employee.fullName,
    employeeCode: employee.employeeCode,
    departmentId: employee.departmentId,
    type: input.type,
    startDate: input.startDate,
    endDate: input.endDate,
    days,
    halfDay: input.halfDay === true,
    reason: input.reason,
    attachmentName: "",
    status: "pending",
    reviewerId: "",
    reviewerName: "",
    reviewerNote: "",
    reviewedAt: null,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await notifyRoles(HR, {
    title: "Leave request",
    body: `${employee.fullName} requested ${days} day(s) of ${input.type.replace("_", " ")} leave.`,
    type: "leave",
    href: "/admin/leaves",
  });
  await audit(actor, { action: "leave.apply", entity: "leaveApplications", entityId: ref.id, summary: `${employee.fullName} applied for leave.` });
  return { id: ref.id, days };
}

export async function attachLeaveFile(actor: SessionUser, id: string, file: { buffer: Buffer; contentType: string; name: string }) {
  if (actor.role !== "employee" || !actor.employeeId) throw new ApiError(403, "Only the employee can attach a file to their own request.");
  const ref = adminDb().collection("leaveApplications").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Leave request was not found.");
  const leave = mapLeave(snap.id, snap.data() ?? {});
  if (leave.employeeId !== actor.employeeId) throw new ApiError(403, "You can only attach a file to your own request.");
  if (leave.status !== "pending") throw new ApiError(409, "Files can only be added while the request is pending.");
  assertDocument(file.buffer, file.contentType);
  const cleanName = file.name.replace(/[^\w.\- ]+/g, "").slice(0, 80) || "supporting-document";
  const path = `employee-documents/${actor.employeeId}/leave-${id}-${cleanName}`;
  await uploadPrivate(path, file.buffer, file.contentType);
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
  if (!path) throw new ApiError(404, "This request has no supporting document.");
  return { url: await signedReadUrl(path), name: leave.attachmentName || "document" };
}

export async function decideLeave(actor: SessionUser, id: string, input: { status: "approved" | "rejected" | "cancelled"; reviewerNote: string }) {
  const ref = adminDb().collection("leaveApplications").doc(id);
  const settings = await getSettings();
  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ApiError(404, "Leave request was not found.");
    const leave = mapLeave(snap.id, snap.data() ?? {});
    if (input.status === "cancelled") {
      if (actor.role === "employee" && actor.employeeId !== leave.employeeId) throw new ApiError(403, "You can only cancel your own request.");
      if (leave.status !== "pending") throw new ApiError(409, "Only a pending request can be cancelled.");
      tx.update(ref, { status: "cancelled", updatedAt: FieldValue.serverTimestamp() });
      return;
    }
    if (!HR.includes(actor.role)) throw new ApiError(403, "Only HR can approve or reject leave.");
    if (leave.status !== "pending") throw new ApiError(409, "This request has already been reviewed.");
    if (input.status === "approved" && leave.type !== "unpaid") {
      const balanceRef = adminDb().collection("leaveBalances").doc(leave.employeeId);
      const balanceSnap = await tx.get(balanceRef);
      const balance = mapBalance(leave.employeeId, balanceSnap.data(), companyYear(settings.timezone));
      if (remaining(balance, leave.type) < leave.days) throw new ApiError(409, "Leave balance is no longer enough to approve this request.");
      tx.set(balanceRef, {
        [leave.type]: { allocated: balance[leave.type].allocated, used: balance[leave.type].used + leave.days },
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    tx.update(ref, {
      status: input.status,
      reviewerId: actor.uid,
      reviewerName: actor.displayName,
      reviewerNote: input.reviewerNote,
      reviewedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  const saved = mapLeave(id, (await ref.get()).data() ?? {});
  await notifyUser(saved.authUid, {
    title: saved.status === "approved" ? "Leave approved" : saved.status === "rejected" ? "Leave rejected" : "Leave cancelled",
    body: saved.reviewerNote || `Your leave from ${saved.startDate} to ${saved.endDate} is ${saved.status}.`,
    type: "leave",
    href: "/employee/leaves",
  });
  await audit(actor, { action: `leave.${saved.status}`, entity: "leaveApplications", entityId: id, summary: `${saved.employeeName}'s leave was ${saved.status}.` });
  return { leave: saved };
}

export type { AttendanceRecord };
