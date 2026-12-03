import "server-only";
import { randomBytes } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { monthsIntoLeaveYear, openingAllocation } from "@/lib/leave-balance";
import { companyDateTime, companyToday, companyYear, leaveYear, minutesFromClock, scheduleIsDue } from "@/lib/time";
import { listLeaveTypes, mapAssignment, shiftIdOn } from "@/lib/server/policies";
import type { AnnouncementInput, DepartmentInput, DesignationInput, EmployeeInput, ProfileInput, ShiftInput } from "@/lib/validators";
import type { Department, Designation, DirectoryUser, Employee, LeaveBalance, SessionUser, Shift, UserRole } from "@/types";
import { syncClaims } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso, mapAttendance, mapBalance, mapDepartment, mapDesignation, mapEmployee, mapLeave, mapShift } from "@/lib/server/mappers";
import { createBulkNotifications, notifyRoles, notifyUser } from "@/lib/server/notify";
import { getSettings } from "@/lib/server/settings";

type OrgMaps = {
  departments: Map<string, Department>;
  designations: Map<string, Designation>;
  shifts: Map<string, Shift>;
};

export function temporaryPassword() {
  return `Rk${randomBytes(5).toString("hex")}!9`;
}

function accountFields(input: {
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  employeeId?: string | null;
  departmentId?: string;
  photoURL?: string;
  active?: boolean;
}) {
  const active = input.active !== false;
  const photoURL = input.photoURL ?? "";
  return {
    uid: input.uid,
    email: input.email,
    fullName: input.fullName,
    displayName: input.fullName,
    role: input.role,
    employeeId: input.employeeId ?? null,
    departmentId: input.departmentId ?? "",
    profilePhoto: photoURL,
    photoURL,
    isActive: active,
    active,
    updatedAt: FieldValue.serverTimestamp(),
  };
}

async function loadOrg(): Promise<OrgMaps> {
  const db = adminDb();
  const [departments, designations, shifts] = await Promise.all([
    db.collection("departments").get(),
    db.collection("designations").get(),
    db.collection("shifts").get(),
  ]);
  return {
    departments: new Map(departments.docs.map((doc) => [doc.id, mapDepartment(doc.id, doc.data())])),
    designations: new Map(designations.docs.map((doc) => [doc.id, mapDesignation(doc.id, doc.data())])),
    shifts: new Map(shifts.docs.map((doc) => [doc.id, mapShift(doc.id, doc.data())])),
  };
}

function enrich(employee: Employee, org: OrgMaps): Employee {
  return {
    ...employee,
    departmentName: org.departments.get(employee.departmentId)?.name ?? "—",
    designationName: org.designations.get(employee.designationId)?.name ?? "—",
    shiftName: org.shifts.get(employee.shiftId)?.name ?? "—",
  };
}

export async function getDirectory() {
  const org = await loadOrg();
  const people = await adminDb().collection("employees").get();
  const counts = new Map<string, number>();
  const names = new Map<string, string>();
  people.docs.forEach((doc) => {
    const data = doc.data();
    names.set(doc.id, String(data.fullName ?? ""));
    if (data.status === "terminated") return;
    const departmentId = String(data.departmentId ?? "");
    counts.set(departmentId, (counts.get(departmentId) ?? 0) + 1);
  });
  return {
    departments: [...org.departments.values()]
      .map((item) => ({ ...item, employeeCount: counts.get(item.id) ?? 0, headName: names.get(item.headEmployeeId) ?? "" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    designations: [...org.designations.values()].sort((a, b) => a.name.localeCompare(b.name)),
    shifts: [...org.shifts.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

async function nextEmployeeCode(prefix: string) {
  const safe = prefix.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "EMP";
  const ref = adminDb().collection("counters").doc("employee");
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const seq = await adminDb().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const next = Number(snap.data()?.seq ?? 0) + 1;
      tx.set(ref, { seq: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return next;
    });
    const code = `${safe}-${String(seq).padStart(4, "0")}`;
    const taken = await adminDb().collection("employees").where("employeeCode", "==", code).limit(1).get();
    if (taken.empty) return code;
  }
  throw new ApiError(409, "Could not assign a unique employee ID. Existing IDs were left unchanged.");
}

async function assertOrg(input: { departmentId?: string; designationId?: string; shiftId?: string }) {
  const org = await loadOrg();
  if (input.departmentId && !org.departments.get(input.departmentId)?.active) throw new ApiError(400, "Choose an active department.");
  if (input.designationId && !org.designations.get(input.designationId)?.active) throw new ApiError(400, "Choose an active designation.");
  const designation = input.designationId ? org.designations.get(input.designationId) : undefined;
  if (designation?.departmentId && input.departmentId && designation.departmentId !== input.departmentId) {
    throw new ApiError(400, "That designation belongs to a different department.");
  }
  if (input.shiftId && !org.shifts.get(input.shiftId)?.active) throw new ApiError(400, "Choose an active shift.");
  return org;
}

function assertEmploymentDates(dateOfBirth: string, joiningDate: string) {
  if (dateOfBirth && joiningDate && joiningDate < dateOfBirth) {
    throw new ApiError(400, "The joining date cannot be before the date of birth.");
  }
}

async function assertEmployeeEmail(email: string, exceptId = "") {
  const [byEmail, byOfficial] = await Promise.all([
    adminDb().collection("employees").where("email", "==", email).limit(5).get(),
    adminDb().collection("employees").where("officialEmail", "==", email).limit(5).get(),
  ]);
  const taken = [...byEmail.docs, ...byOfficial.docs].some((doc) => doc.id !== exceptId);
  if (taken) throw new ApiError(409, "An employee with this email already exists. Open that record instead of creating another.");
}

async function assertReportingManager(employeeId: string | null, managerId: string) {
  if (!managerId) return;
  if (employeeId && managerId === employeeId) throw new ApiError(400, "An employee cannot report to themselves.");
  const seen = new Set<string>(employeeId ? [employeeId] : []);
  let current = managerId;
  for (let depth = 0; depth < 25; depth += 1) {
    if (seen.has(current)) throw new ApiError(400, "That reporting manager creates a circular hierarchy.");
    seen.add(current);
    const snap = await adminDb().collection("employees").doc(current).get();
    if (!snap.exists) throw new ApiError(400, "Choose a reporting manager who exists.");
    if (String(snap.data()?.status ?? "") === "terminated") throw new ApiError(400, "A terminated employee cannot be the reporting manager.");
    current = String(snap.data()?.reportingManagerId ?? "");
    if (!current) return;
  }
  throw new ApiError(400, "The reporting chain is too deep to verify.");
}

export async function listEmployees(url: URL) {
  const status = url.searchParams.get("status") || "active";
  const departmentId = url.searchParams.get("departmentId") || "";
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const snap = await adminDb().collection("employees").orderBy("nameLower").limit(1000).get();
  const org = await loadOrg();
  const settings = await getSettings();
  const month = companyToday(settings.timezone).slice(0, 7);
  const designationId = url.searchParams.get("designationId") || "";
  const from = url.searchParams.get("from") || "";
  const to = url.searchParams.get("to") || "";
  const all = snap.docs.map((doc) => enrich(mapEmployee(doc.id, doc.data()), org));
  const stats = {
    total: all.length,
    active: all.filter((item) => item.status === "active").length,
    inactive: all.filter((item) => item.status === "inactive").length,
    joinedThisMonth: all.filter((item) => item.joiningDate.startsWith(month)).length,
    departments: new Set(all.filter((item) => item.status !== "terminated").map((item) => item.departmentId)).size,
  };
  let items = all;
  if (status !== "all") items = items.filter((item) => item.status === status);
  if (departmentId) items = items.filter((item) => item.departmentId === departmentId);
  if (designationId) items = items.filter((item) => item.designationId === designationId);
  if (from) items = items.filter((item) => item.joiningDate >= from);
  if (to) items = items.filter((item) => item.joiningDate <= to);
  if (q) {
    items = items.filter((item) =>
      item.nameLower.includes(q) ||
      item.employeeCode.toLowerCase().includes(q) ||
      item.email.toLowerCase().includes(q) ||
      item.mobile.includes(q),
    );
  }
  return { items, stats };
}

export async function getEmployeeBundle(actor: SessionUser, id: string) {
  if (actor.role === "kiosk") throw new ApiError(403, "Kiosk accounts cannot open employee records.");
  if (actor.role === "employee" && actor.employeeId !== id) {
    throw new ApiError(403, "You can only open your own profile.");
  }
  const snap = await adminDb().collection("employees").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Employee was not found.");
  const org = await loadOrg();
  const employee = enrich(mapEmployee(snap.id, snap.data() ?? {}), org);
  const settings = await getSettings();
  const [attendanceSnap, leaveSnap, balanceSnap] = await Promise.all([
    adminDb().collection("attendance").where("employeeId", "==", id).get(),
    adminDb().collection("leaveApplications").where("employeeId", "==", id).get(),
    adminDb().collection("leaveBalances").doc(id).get(),
  ]);
  const attendanceAll = attendanceSnap.docs
    .map((doc) => ({ ...mapAttendance(doc.id, doc.data()), departmentName: employee.departmentName }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const attendance = attendanceAll.slice(0, 90);
  const leaves = leaveSnap.docs
    .map((doc) => mapLeave(doc.id, doc.data()))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const present = attendanceAll.filter((record) => record.status === "present" || record.status === "late" || record.status === "half_day").length;
  const absent = attendanceAll.filter((record) => record.status === "absent").length;
  const leaveDays = leaves.filter((leave) => leave.status === "approved").reduce((sum, leave) => sum + leave.days, 0);
  if (employee.reportingManagerId) {
    const manager = await adminDb().collection("employees").doc(employee.reportingManagerId).get();
    employee.reportingManagerName = String(manager.data()?.fullName ?? "");
  }
  return {
    summary: {
      present,
      absent,
      leaveDays,
      attendancePercentage: present + absent === 0 ? 0 : Math.round((present / (present + absent)) * 1000) / 10,
    },
    employee,
    shift: org.shifts.get(employee.shiftId) ?? null,
    balances: mapBalance(id, balanceSnap.data(), companyYear(settings.timezone)),
    attendance,
    leaves,
    timezone: settings.timezone,
  };
}

export async function createEmployee(actor: SessionUser, input: EmployeeInput) {
  const email = input.email.trim().toLowerCase();
  const org = await assertOrg(input);
  assertEmploymentDates(input.dateOfBirth, input.joiningDate);
  if (input.reportingManagerId) await assertReportingManager(null, input.reportingManagerId);
  try {
    await adminAuth().getUserByEmail(email);
    throw new ApiError(409, "A login with this email already exists. Open that employee instead of creating another.");
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const code = typeof error === "object" && error && "code" in error ? String((error as { code: string }).code) : "";
    if (!code.includes("user-not-found")) throw error;
  }
  await assertEmployeeEmail(email);
  const shift = org.shifts.get(input.shiftId);
  const settings = await getSettings();
  const employeeCode = await nextEmployeeCode(settings.employeeIdPrefix);
  const password = temporaryPassword();
  const loginEnabled = input.loginEnabled !== false && (input.status ?? "active") === "active";
  const authUser = await adminAuth().createUser({
    email,
    password,
    displayName: input.fullName,
    disabled: !loginEnabled,
  });
  const ref = adminDb().collection("employees").doc();
  try {
    const batch = adminDb().batch();
    batch.set(ref, {
      ...input,
      email,
      employeeCode,
      nameLower: input.fullName.toLowerCase(),
      photoURL: "",
      photoPath: "",
      profilePhoto: "",
      employeeId: employeeCode,
      officialEmail: email,
      phone: input.mobile,
      currentAddress: input.address,
      employmentStatus: input.status ?? "active",
      uid: authUser.uid,
      status: input.status ?? "active",
      authUid: authUser.uid,
      loginEnabled,
      weeklyOff: input.weeklyOff.length ? input.weeklyOff : shift?.weeklyOff ?? [0],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    });
    batch.set(adminDb().collection("users").doc(authUser.uid), {
      ...accountFields({
        uid: authUser.uid,
        email,
        fullName: input.fullName,
        role: "employee",
        employeeId: ref.id,
        departmentId: input.departmentId,
        active: loginEnabled,
      }),
      createdAt: FieldValue.serverTimestamp(),
    });
    const types = await listLeaveTypes();
    const months = monthsIntoLeaveYear(companyToday(settings.timezone), settings.leaveYearStart);
    const grant = (code: "casual" | "sick" | "earned" | "unpaid") => {
      const type = types.find((item) => item.code === code);
      if (!type) return settings.leavePolicy[code];
      return openingAllocation({ annualAllowance: type.annualAllowance, accrual: type.accrual, carryForwardLimit: type.carryForwardLimit, unused: 0, monthsIntoYear: months });
    };
    batch.set(adminDb().collection("leaveBalances").doc(ref.id), {
      year: leaveYear(settings.timezone, settings.leaveYearStart),
      casual: { allocated: grant("casual"), used: 0 },
      sick: { allocated: grant("sick"), used: 0 },
      earned: { allocated: grant("earned"), used: 0 },
      unpaid: { allocated: grant("unpaid"), used: 0 },
      updatedAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    try {
      await adminAuth().deleteUser(authUser.uid);
    } catch {
      throw new ApiError(500, "The employee record was not saved, and the new login could not be removed. Disable that login before trying again.");
    }
    throw error;
  }
  await syncClaims(authUser.uid, "employee", ref.id);
  await audit(actor, {
    action: "employee.create",
    entity: "employees",
    entityId: ref.id,
    summary: `Added ${input.fullName} (${employeeCode}).`,
    after: { employeeCode, status: input.status ?? "active", departmentId: input.departmentId, designationId: input.designationId },
  });
  await notifyRoles(["super_admin", "hr_admin"], {
    title: "Employee added",
    body: `${input.fullName} (${employeeCode}) is in the directory.`,
    type: "employee",
    href: `/admin/employees/${ref.id}`,
    dedupeKey: `employee:${ref.id}`,
  }).catch(() => undefined);
  await audit(actor, { action: "user.create", entity: "users", entityId: authUser.uid, summary: `Created the employee login for ${input.fullName}.` });
  const snap = await ref.get();
  return { employee: enrich(mapEmployee(ref.id, snap.data() ?? {}), org), temporaryPassword: password };
}

export async function updateEmployee(actor: SessionUser, id: string, input: Partial<EmployeeInput>) {
  const ref = adminDb().collection("employees").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Employee was not found.");
  const current = mapEmployee(id, snap.data() ?? {});
  if (input.departmentId || input.designationId || input.shiftId) {
    await assertOrg({
      departmentId: input.departmentId,
      designationId: input.designationId,
      shiftId: input.shiftId,
    });
  }
  const nextName = input.fullName ?? current.fullName;
  const nextEmail = (input.email ?? current.email).trim().toLowerCase();
  const nextStatus = input.status ?? current.status;
  const loginEnabled = nextStatus === "active" && (input.loginEnabled ?? current.loginEnabled);
  assertEmploymentDates(input.dateOfBirth ?? current.dateOfBirth, input.joiningDate ?? current.joiningDate);
  if (input.email && nextEmail !== current.email.trim().toLowerCase()) await assertEmployeeEmail(nextEmail, id);
  if (input.reportingManagerId) await assertReportingManager(id, input.reportingManagerId);
  if (input.departmentId || input.designationId) {
    const directory = await loadOrg();
    const departmentId = input.departmentId ?? current.departmentId;
    const designationId = input.designationId ?? current.designationId;
    const designation = directory.designations.get(designationId);
    if (designation?.departmentId && departmentId && designation.departmentId !== departmentId) {
      throw new ApiError(400, "That designation belongs to a different department.");
    }
  }
  await ref.set({
    ...input,
    ...(input.email ? { email: nextEmail } : {}),
    nameLower: nextName.toLowerCase(),
    ...(input.email ? { officialEmail: nextEmail } : {}),
    ...(input.mobile ? { phone: input.mobile } : {}),
    ...(input.address ? { currentAddress: input.address } : {}),
    ...(input.status ? { employmentStatus: input.status } : {}),
    loginEnabled,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  if (current.authUid) {
    const active = loginEnabled;
    await adminAuth().updateUser(current.authUid, {
      email: nextEmail,
      displayName: nextName,
      disabled: !active,
    });
    if (!active) await adminAuth().revokeRefreshTokens(current.authUid);
    await adminDb().collection("users").doc(current.authUid).set({
      email: nextEmail,
      fullName: nextName,
      displayName: nextName,
      departmentId: input.departmentId ?? current.departmentId,
      isActive: active,
      active,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
  await audit(actor, {
    action: "employee.update",
    entity: "employees",
    entityId: id,
    summary: `Updated ${nextName}.`,
    before: { fullName: current.fullName, status: current.status, departmentId: current.departmentId, designationId: current.designationId, shiftId: current.shiftId, reportingManagerId: current.reportingManagerId },
    after: {
      fullName: nextName,
      status: nextStatus,
      departmentId: input.departmentId ?? current.departmentId,
      designationId: input.designationId ?? current.designationId,
      shiftId: input.shiftId ?? current.shiftId,
      reportingManagerId: input.reportingManagerId ?? current.reportingManagerId,
    },
  });
  if (input.status && input.status !== current.status && (input.status === "inactive" || input.status === "terminated")) {
    const { notifyAssetClearance } = await import("@/lib/server/assets");
    await notifyAssetClearance(actor, id).catch(() => undefined);
  }
  if (input.status && input.status !== current.status && current.authUid) {
    if (input.status !== "active") {
      await audit(actor, { action: "user.deactivate", entity: "users", entityId: current.authUid, summary: `Deactivated the login for ${nextName}.` });
    }
    await notifyUser(current.authUid, {
      title: "Employment status updated",
      body: `Your employment status is now ${input.status.replace("_", " ")}.`,
      type: "employee",
      href: "/employee/profile",
    });
  }
  return getEmployeeBundle(actor, id);
}

export async function setEmployeePhoto(actor: SessionUser, id: string, photoURL: string, photoPath: string) {
  const ref = adminDb().collection("employees").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Employee was not found.");
  const current = mapEmployee(id, snap.data() ?? {});
  if (actor.role === "employee" && actor.employeeId !== id) throw new ApiError(403, "You can only update your own photo.");
  await ref.set({ photoURL, profilePhoto: photoURL, photoPath, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  if (current.authUid) {
    await adminDb().collection("users").doc(current.authUid).set({
      photoURL,
      profilePhoto: photoURL,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
  await audit(actor, { action: "employee.photo", entity: "employees", entityId: id, summary: `Updated the photo for ${current.fullName}.` });
  return { photoURL };
}

export async function removeEmployee(actor: SessionUser, id: string) {
  const ref = adminDb().collection("employees").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Employee was not found.");
  const current = mapEmployee(id, snap.data() ?? {});
  const [attendance, leave, payroll, assets, expenses] = await Promise.all([
    adminDb().collection("attendance").where("employeeId", "==", id).limit(1).get(),
    adminDb().collection("leaveApplications").where("employeeId", "==", id).limit(1).get(),
    adminDb().collection("payrollRecords").where("employeeId", "==", id).limit(1).get(),
    adminDb().collection("assetAllocations").where("employeeId", "==", id).limit(1).get(),
    adminDb().collection("expenseClaims").where("employeeId", "==", id).limit(1).get(),
  ]);
  if (!attendance.empty || !leave.empty || !payroll.empty || !assets.empty || !expenses.empty) {
    throw new ApiError(409, "This employee has attendance, leave, payroll, asset, or expense history. Deactivate the profile instead of deleting it.");
  }
  if (current.authUid) {
    await adminAuth().deleteUser(current.authUid).catch(() => undefined);
    await adminDb().collection("users").doc(current.authUid).delete();
  }
  await adminDb().collection("leaveBalances").doc(id).delete().catch(() => undefined);
  await ref.delete();
  await audit(actor, { action: "employee.delete", entity: "employees", entityId: id, summary: `Permanently deleted ${current.fullName}.` });
}

export async function updateOwnProfile(actor: SessionUser, input: ProfileInput) {
  if (!actor.employeeId) throw new ApiError(404, "No employee profile is linked to this login.");
  const ref = adminDb().collection("employees").doc(actor.employeeId);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Employee was not found.");
  const current = mapEmployee(actor.employeeId, snap.data() ?? {});
  const mobile = input.mobile.trim();
  const address = input.address.trim();
  const personalEmail = input.personalEmail === undefined ? current.personalEmail : input.personalEmail.trim().toLowerCase();
  const bloodGroup = input.bloodGroup === undefined ? current.bloodGroup : input.bloodGroup.trim();
  const permanentAddress = input.permanentAddress === undefined ? current.permanentAddress : input.permanentAddress.trim();
  await ref.set({
    mobile,
    phone: mobile,
    address,
    currentAddress: address,
    emergencyContactName: input.emergencyContactName.trim(),
    emergencyContactPhone: input.emergencyContactPhone.trim(),
    personalEmail,
    bloodGroup,
    permanentAddress,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await audit(actor, {
    action: "profile.update",
    entity: "employees",
    entityId: actor.employeeId,
    summary: "Updated own contact details.",
    before: { mobile: current.mobile, personalEmail: current.personalEmail },
    after: { mobile, personalEmail },
  });
  return getEmployeeBundle(actor, actor.employeeId);
}

async function guardUnused(collection: "departments" | "designations" | "shifts", field: string, id: string, label: string) {
  const checks = [
    adminDb().collection("employees").where(field, "==", id).limit(1).get(),
    collection === "departments" ? adminDb().collection("attendance").where("departmentId", "==", id).limit(1).get() : Promise.resolve(null),
    collection === "departments" ? adminDb().collection("leaveApplications").where("departmentId", "==", id).limit(1).get() : Promise.resolve(null),
    collection === "departments" ? adminDb().collection("announcements").where("departmentId", "==", id).limit(1).get() : Promise.resolve(null),
  ];
  const [employees, attendance, leave, announcements] = await Promise.all(checks);
  if ((employees && !employees.empty) || (attendance && !attendance.empty) || (leave && !leave.empty) || (announcements && !announcements.empty)) {
    throw new ApiError(409, `This ${label} is already used. Mark it inactive instead of deleting it.`);
  }
}

async function assertUniqueDepartment(code: string, name: string, exceptId = "") {
  const snap = await adminDb().collection("departments").get();
  const codeKey = code.trim().toLowerCase();
  const nameKey = name.trim().toLowerCase();
  if (snap.docs.some((doc) => doc.id !== exceptId && String(doc.data().code ?? "").trim().toLowerCase() === codeKey)) {
    throw new ApiError(409, "A department already uses that code.");
  }
  if (snap.docs.some((doc) => doc.id !== exceptId && String(doc.data().name ?? "").trim().toLowerCase() === nameKey)) {
    throw new ApiError(409, "A department with that name already exists.");
  }
}

async function assertDesignation(input: { name?: string; departmentId?: string }, exceptId = "") {
  if (input.departmentId) {
    const department = await adminDb().collection("departments").doc(input.departmentId).get();
    if (!department.exists) throw new ApiError(400, "Choose a department for this designation.");
  }
  if (!input.name) return;
  const snap = await adminDb().collection("designations").get();
  const nameKey = input.name.trim().toLowerCase();
  const departmentId = input.departmentId ?? "";
  const taken = snap.docs.some((doc) => doc.id !== exceptId && String(doc.data().name ?? "").trim().toLowerCase() === nameKey && String(doc.data().departmentId ?? "") === departmentId);
  if (taken) throw new ApiError(409, "A designation with that name already exists for this department.");
}

export async function createDepartment(actor: SessionUser, input: DepartmentInput) {
  const code = input.code.trim().toUpperCase();
  await assertUniqueDepartment(code, input.name);
  const ref = adminDb().collection("departments").doc();
  await ref.set({ ...input, code, description: input.description ?? "", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  await audit(actor, { action: "department.create", entity: "departments", entityId: ref.id, summary: `Created department ${input.name}.` });
  return mapDepartment(ref.id, { ...input, code });
}

export async function updateDepartment(actor: SessionUser, id: string, input: Partial<DepartmentInput>) {
  const ref = adminDb().collection("departments").doc(id);
  const current = await ref.get();
  if (!current.exists) throw new ApiError(404, "Department was not found.");
  const code = input.code ? input.code.trim().toUpperCase() : String(current.data()?.code ?? "");
  const name = input.name ?? String(current.data()?.name ?? "");
  await assertUniqueDepartment(code, name, id);
  await ref.set({ ...input, ...(input.code ? { code } : {}), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  const previous = current.data() ?? {};
  await audit(actor, {
    action: "department.update",
    entity: "departments",
    entityId: id,
    summary: "Updated a department.",
    before: { name: String(previous.name ?? ""), code: String(previous.code ?? ""), active: previous.active !== false },
    after: { name, code, active: input.active ?? previous.active !== false },
  });
  const snap = await ref.get();
  return mapDepartment(id, snap.data() ?? {});
}

export async function deleteDepartment(actor: SessionUser, id: string) {
  await guardUnused("departments", "departmentId", id, "department");
  await adminDb().collection("departments").doc(id).delete();
  await audit(actor, { action: "department.delete", entity: "departments", entityId: id, summary: "Deleted a department." });
}

export async function createDesignation(actor: SessionUser, input: DesignationInput) {
  await assertDesignation(input);
  const ref = adminDb().collection("designations").doc();
  await ref.set({ ...input, level: input.level ?? "", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  await audit(actor, { action: "designation.create", entity: "designations", entityId: ref.id, summary: `Created designation ${input.name}.` });
  return mapDesignation(ref.id, { ...input });
}

export async function updateDesignation(actor: SessionUser, id: string, input: Partial<DesignationInput>) {
  const ref = adminDb().collection("designations").doc(id);
  const current = await ref.get();
  if (!current.exists) throw new ApiError(404, "Designation was not found.");
  const previous = current.data() ?? {};
  const name = input.name ?? String(previous.name ?? "");
  const departmentId = input.departmentId ?? String(previous.departmentId ?? "");
  await assertDesignation({ name, departmentId }, id);
  await ref.set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, {
    action: "designation.update",
    entity: "designations",
    entityId: id,
    summary: "Updated a designation.",
    before: { name: String(previous.name ?? ""), departmentId: String(previous.departmentId ?? ""), active: previous.active !== false },
    after: { name, departmentId, active: input.active ?? previous.active !== false },
  });
  const snap = await ref.get();
  return mapDesignation(id, snap.data() ?? {});
}

export async function deleteDesignation(actor: SessionUser, id: string) {
  await guardUnused("designations", "designationId", id, "designation");
  await adminDb().collection("designations").doc(id).delete();
  await audit(actor, { action: "designation.delete", entity: "designations", entityId: id, summary: "Deleted a designation." });
}

function assertShiftWindow(startTime: string, endTime: string, breakMinutes: number) {
  const start = minutesFromClock(startTime);
  let end = minutesFromClock(endTime);
  if (end <= start) end += 24 * 60;
  if (breakMinutes >= end - start) throw new ApiError(400, "The break has to be shorter than the shift.");
}

async function assertUniqueShiftCode(code: string, exceptId = "") {
  const snap = await adminDb().collection("shifts").get();
  const taken = snap.docs.some((doc) => doc.id !== exceptId && String(doc.data().code ?? "").trim().toLowerCase() === code.trim().toLowerCase());
  if (taken) throw new ApiError(409, "A shift with this code already exists.");
}

export async function createShift(actor: SessionUser, input: ShiftInput) {
  assertShiftWindow(input.startTime, input.endTime, input.breakMinutes);
  await assertUniqueShiftCode(input.code);
  const ref = adminDb().collection("shifts").doc();
  await ref.set({ ...input, code: input.code.trim(), createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  await audit(actor, { action: "shift.create", entity: "shifts", entityId: ref.id, summary: `Created shift ${input.name}.` });
  return mapShift(ref.id, { ...input, code: input.code.trim() });
}

export async function updateShift(actor: SessionUser, id: string, input: Partial<ShiftInput>) {
  const ref = adminDb().collection("shifts").doc(id);
  const currentSnap = await ref.get();
  if (!currentSnap.exists) throw new ApiError(404, "Shift was not found.");
  const current = currentSnap.data() ?? {};
  assertShiftWindow(
    input.startTime ?? String(current.startTime ?? "09:00"),
    input.endTime ?? String(current.endTime ?? "18:00"),
    input.breakMinutes ?? Number(current.breakMinutes ?? 0),
  );
  if (input.code) await assertUniqueShiftCode(input.code, id);
  await ref.set({ ...input, ...(input.code ? { code: input.code.trim() } : {}), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, { action: "shift.update", entity: "shifts", entityId: id, summary: "Updated a shift." });
  const snap = await ref.get();
  return mapShift(id, snap.data() ?? {});
}

export async function deleteShift(actor: SessionUser, id: string) {
  await guardUnused("shifts", "shiftId", id, "shift");
  const [attendance, assignments] = await Promise.all([
    adminDb().collection("attendance").where("shiftId", "==", id).limit(1).get(),
    adminDb().collection("shiftAssignments").where("shiftId", "==", id).limit(1).get(),
  ]);
  if (!attendance.empty || !assignments.empty) throw new ApiError(409, "This shift is already used on attendance or a scheduled change. Deactivate it instead of deleting it.");
  await adminDb().collection("shifts").doc(id).delete();
  await audit(actor, { action: "shift.delete", entity: "shifts", entityId: id, summary: "Deleted a shift." });
}

export async function shiftOverview() {
  const settings = await getSettings();
  const today = companyToday(settings.timezone);
  const [employeesSnap, assignmentSnap, shiftSnap] = await Promise.all([
    adminDb().collection("employees").get(),
    adminDb().collection("shiftAssignments").get(),
    adminDb().collection("shifts").get(),
  ]);
  const assignments = assignmentSnap.docs.map((doc) => mapAssignment(doc.id, doc.data()));
  const shifts = shiftSnap.docs.map((doc) => mapShift(doc.id, doc.data()));
  const people = employeesSnap.docs.map((doc) => mapEmployee(doc.id, doc.data())).filter((employee) => employee.status !== "terminated");
  const activeShifts = new Set(shifts.filter((shift) => shift.active).map((shift) => shift.id));
  const counts = new Map<string, number>();
  let unassigned = 0;
  people.filter((employee) => employee.status === "active").forEach((employee) => {
    const shiftId = shiftIdOn(assignments, employee.id, today, employee.shiftId);
    if (!activeShifts.has(shiftId)) unassigned += 1;
    else counts.set(shiftId, (counts.get(shiftId) ?? 0) + 1);
  });
  const names = new Map(people.map((employee) => [employee.id, employee.fullName]));
  const shiftNames = new Map(shifts.map((shift) => [shift.id, shift.name]));
  const upcoming = assignments
    .filter((item) => item.effectiveDate > today)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
    .slice(0, 8)
    .map((item) => ({ employeeName: names.get(item.employeeId) ?? "Employee", shiftName: shiftNames.get(item.shiftId) ?? "Shift", effectiveDate: item.effectiveDate }));
  return { counts: Object.fromEntries(counts), unassigned, upcoming };
}

export async function assignShift(actor: SessionUser, id: string, input: { employeeIds: string[]; departmentId: string; effectiveDate: string }) {
  const db = adminDb();
  const shiftSnap = await db.collection("shifts").doc(id).get();
  if (!shiftSnap.exists) throw new ApiError(404, "Shift was not found.");
  if (shiftSnap.data()?.active === false) throw new ApiError(409, "Activate this shift before assigning people to it.");
  const settings = await getSettings();
  const effectiveDate = input.effectiveDate || companyToday(settings.timezone);
  const fromDepartment = input.departmentId
    ? (await db.collection("employees").where("departmentId", "==", input.departmentId).get()).docs.map((doc) => doc.id)
    : [];
  const selected = [...new Set([...input.employeeIds, ...fromDepartment])];
  if (!selected.length) throw new ApiError(400, "Select at least one employee or a department.");
  const existing = [];
  for (let index = 0; index < selected.length; index += 100) {
    const refs = selected.slice(index, index + 100).map((employeeId) => db.collection("employees").doc(employeeId));
    existing.push(...await db.getAll(...refs));
  }
  if (existing.some((doc) => !doc.exists)) throw new ApiError(400, "One of the selected people was not found.");
  const chosen = new Set(input.employeeIds);
  if (existing.some((doc) => chosen.has(doc.id) && doc.data()?.status !== "active")) {
    throw new ApiError(400, "Shift assignments can only be saved for active employees.");
  }
  const active = existing.filter((doc) => doc.data()?.status === "active");
  if (!active.length) throw new ApiError(400, "Select at least one active employee.");
  const activeIds = active.map((doc) => doc.id);
  const prior = await db.collection("shiftAssignments").where("effectiveDate", "==", effectiveDate).get();
  const clashes = prior.docs.filter((doc) => activeIds.includes(String(doc.data().employeeId ?? "")));
  if (clashes.some((doc) => String(doc.data().shiftId ?? "") !== id)) {
    throw new ApiError(409, "One of these people already has a different shift change on that date.");
  }
  const already = new Set(clashes.map((doc) => String(doc.data().employeeId ?? "")));
  const pending = active.filter((doc) => !already.has(doc.id));
  if (!pending.length) return;
  const batch = db.batch();
  pending.forEach((doc) => {
    const assignment = db.collection("shiftAssignments").doc();
    batch.set(assignment, {
      employeeId: doc.id,
      shiftId: id,
      previousShiftId: String(doc.data()?.shiftId ?? ""),
      effectiveDate,
      assignedBy: actor.uid,
      createdAt: FieldValue.serverTimestamp(),
    });
    if (effectiveDate <= companyToday(settings.timezone)) {
      batch.set(doc.ref, { shiftId: id, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
  });
  await batch.commit();
  await Promise.all(pending.map(async (doc) => {
    const authUid = String(doc.data()?.authUid ?? "");
    if (!authUid) return;
    await notifyUser(authUid, {
      title: "Shift updated",
      body: `Your shift changes to ${String(shiftSnap.data()?.name ?? "a new shift")} on ${effectiveDate}.`,
      type: "shift",
      href: "/employee/shifts",
      dedupeKey: `shift:${doc.id}:${effectiveDate}`,
    }).catch(() => undefined);
  }));
  await audit(actor, {
    action: "shift.assign",
    entity: "shifts",
    entityId: id,
    summary: `Assigned ${pending.length} employee(s) to ${shiftSnap.data()?.name} from ${effectiveDate}.`,
    after: { effectiveDate, assigned: pending.length },
  });
}

export async function listUsers(): Promise<DirectoryUser[]> {
  const snap = await adminDb().collection("users").get();
  return snap.docs
    .map((doc) => {
      const data = doc.data();
      const active = data.active !== false && data.isActive !== false;
      return {
        uid: doc.id,
        email: String(data.email ?? ""),
        displayName: String(data.fullName || data.displayName || ""),
        role: data.role as UserRole,
        employeeId: data.employeeId ? String(data.employeeId) : null,
        departmentId: data.departmentId ? String(data.departmentId) : "",
        active,
        photoURL: String(data.profilePhoto || data.photoURL || ""),
        createdAt: iso(data.createdAt),
        lastLoginAt: iso(data.lastLoginAt),
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

async function employeeDepartment(uid: string, employeeId: string) {
  const employee = await adminDb().collection("employees").doc(employeeId).get();
  if (!employee.exists) throw new ApiError(400, "That employee profile does not exist.");
  const owner = String(employee.data()?.authUid ?? "");
  if (owner && owner !== uid) throw new ApiError(409, "That employee profile is already linked to another account.");
  return String(employee.data()?.departmentId ?? "");
}

async function applyEmployeeLink(uid: string, previousEmployeeId: string | null, nextEmployeeId: string | null) {
  if (previousEmployeeId && previousEmployeeId !== nextEmployeeId) {
    const previous = await adminDb().collection("employees").doc(previousEmployeeId).get();
    if (previous.exists && String(previous.data()?.authUid ?? "") === uid) {
      await previous.ref.set({ authUid: "", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }
  }
  if (nextEmployeeId) {
    await adminDb().collection("employees").doc(nextEmployeeId).set({
      authUid: uid,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
}

export async function updateUser(actor: SessionUser, uid: string, input: {
  role?: UserRole;
  active?: boolean;
  displayName?: string;
  employeeId?: string | null;
}) {
  if (actor.role !== "super_admin") throw new ApiError(403, "Only a super administrator can change accounts.");
  if (actor.uid === uid && input.role && input.role !== actor.role) {
    throw new ApiError(403, "You cannot change your own role.");
  }
  if (actor.uid === uid && input.active === false) throw new ApiError(403, "You cannot disable your own account.");
  const ref = adminDb().collection("users").doc(uid);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "User was not found.");
  const current = snap.data() ?? {};
  const currentRole = current.role as UserRole;
  const previousEmployeeId = current.employeeId ? String(current.employeeId) : null;
  const nextRole = input.role ?? currentRole;
  const touchesAccess = input.role != null || input.employeeId !== undefined;
  let nextEmployeeId = previousEmployeeId;
  let departmentId = current.departmentId ? String(current.departmentId) : "";
  if (touchesAccess) {
    nextEmployeeId = nextRole === "employee" ? (input.employeeId ?? previousEmployeeId) : null;
    if (nextRole === "employee" && !nextEmployeeId) {
      throw new ApiError(400, "Link an employee profile before assigning the employee role.");
    }
    departmentId = nextEmployeeId ? await employeeDepartment(uid, nextEmployeeId) : "";
  }
  if (currentRole === "super_admin" && (input.role && input.role !== "super_admin" || input.active === false)) {
    const admins = await adminDb().collection("users").where("role", "==", "super_admin").get();
    const activeAdmins = admins.docs.filter((doc) => doc.id !== uid && doc.data().active !== false && doc.data().isActive !== false);
    if (activeAdmins.length === 0) throw new ApiError(409, "Keep at least one active super administrator.");
  }
  const nextName = input.displayName || String(current.fullName || current.displayName || "");
  const claimsEmployeeId = nextRole === "employee" ? nextEmployeeId : touchesAccess ? null : previousEmployeeId;
  const previousDepartmentId = current.departmentId ? String(current.departmentId) : "";
  await ref.set({
    ...(input.role ? { role: input.role } : {}),
    ...(input.active != null ? { active: input.active, isActive: input.active } : {}),
    ...(input.displayName ? { displayName: input.displayName, fullName: input.displayName } : {}),
    ...(touchesAccess ? { employeeId: claimsEmployeeId, departmentId } : {}),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  if (touchesAccess) {
    try {
      await applyEmployeeLink(uid, previousEmployeeId, nextRole === "employee" ? nextEmployeeId : null);
    } catch (error) {
      await ref.set({
        role: currentRole,
        employeeId: previousEmployeeId,
        departmentId: previousDepartmentId,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      throw error;
    }
  }
  if (input.active != null) {
    await adminAuth().updateUser(uid, { disabled: !input.active });
    if (!input.active) await adminAuth().revokeRefreshTokens(uid);
  }
  await syncClaims(uid, nextRole, claimsEmployeeId);
  if (input.role && input.role !== currentRole) {
    await audit(actor, {
      action: "user.role",
      entity: "users",
      entityId: uid,
      summary: `Changed ${current.email ?? uid} from ${currentRole} to ${input.role}.`,
      before: { role: currentRole },
      after: { role: input.role },
    });
  }
  if (touchesAccess && nextEmployeeId !== previousEmployeeId) {
    await audit(actor, {
      action: "user.link",
      entity: "users",
      entityId: uid,
      summary: nextEmployeeId ? `Linked ${current.email ?? uid} to employee ${nextEmployeeId}.` : `Removed the employee link from ${current.email ?? uid}.`,
    });
  }
  if (input.active === false) {
    await audit(actor, { action: "user.deactivate", entity: "users", entityId: uid, summary: `Deactivated ${current.email ?? nextName}.` });
  } else if (input.active === true && (current.active === false || current.isActive === false)) {
    await audit(actor, { action: "user.reactivate", entity: "users", entityId: uid, summary: `Reactivated ${current.email ?? nextName}.` });
  }
}

export async function resetPassword(actor: SessionUser, uid: string, password: string) {
  if (actor.uid === uid) throw new ApiError(403, "Use Change password to update your own password.");
  if (actor.role !== "super_admin") {
    const target = await adminDb().collection("users").doc(uid).get();
    const role = target.data()?.role as UserRole | undefined;
    if (role === "super_admin" || role === "hr_admin") {
      throw new ApiError(403, "Only a super administrator can reset another administrator password.");
    }
  }
  await adminAuth().updateUser(uid, { password });
  await adminAuth().revokeRefreshTokens(uid);
  await audit(actor, { action: "user.password", entity: "users", entityId: uid, summary: "Reset an account password." });
}

export async function createStaffAccount(actor: SessionUser, input: { fullName: string; email: string; role: "hr_admin" | "kiosk" }) {
  if (actor.role !== "super_admin") throw new ApiError(403, "Only a super administrator can create staff accounts.");
  const password = temporaryPassword();
  const email = input.email.trim().toLowerCase();
  const authUser = await adminAuth().createUser({
    email,
    password,
    displayName: input.fullName,
  });
  try {
    await adminDb().collection("users").doc(authUser.uid).set({
      ...accountFields({
        uid: authUser.uid,
        email,
        fullName: input.fullName,
        role: input.role,
        employeeId: null,
        active: true,
      }),
      createdAt: FieldValue.serverTimestamp(),
    });
    await syncClaims(authUser.uid, input.role, null);
  } catch (error) {
    try {
      await adminAuth().deleteUser(authUser.uid);
    } catch {
      throw new ApiError(500, "The staff login was not saved completely, and the new authentication account could not be removed. Disable that login before trying again.");
    }
    throw error;
  }
  await audit(actor, { action: "user.create", entity: "users", entityId: authUser.uid, summary: `Created a ${input.role} account for ${input.fullName}.` });
  return { uid: authUser.uid, temporaryPassword: password };
}

function mapAnnouncement(id: string, data: Record<string, unknown>) {
  const status = data.status === "draft" || data.status === "scheduled" || data.status === "archived" || data.status === "published"
    ? data.status
    : data.active === false ? "archived" : "published";
  const audience = data.audience === "department" || data.audience === "employees" ? data.audience : "all";
  return {
    id,
    title: String(data.title ?? ""),
    body: String(data.body ?? ""),
    audience,
    departmentId: String(data.departmentId ?? ""),
    employeeIds: Array.isArray(data.employeeIds) ? data.employeeIds.map(String) : [],
    category: String(data.category ?? "general"),
    priority: (data.priority === "high" || data.priority === "low" ? data.priority : "normal") as "low" | "normal" | "high",
    status,
    publishAt: String(data.publishAt ?? ""),
    expiresAt: String(data.expiresAt ?? ""),
    pinned: data.pinned === true,
    active: data.active !== false && status === "published",
    authorId: String(data.authorId ?? ""),
    authorName: String(data.authorName ?? ""),
    coverPath: String(data.coverPath ?? ""),
    attachmentPath: String(data.attachmentPath ?? ""),
    attachmentName: String(data.attachmentName ?? ""),
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
  };
}

async function audienceUserIds(input: { audience: string; departmentId?: string; employeeIds?: string[] }) {
  const employees = await adminDb().collection("employees").where("status", "==", "active").get();
  return employees.docs.flatMap((doc) => {
    const data = doc.data();
    const authUid = String(data.authUid ?? "");
    if (!authUid) return [];
    if (input.audience === "department" && data.departmentId !== input.departmentId) return [];
    if (input.audience === "employees" && !input.employeeIds?.includes(doc.id)) return [];
    return [authUid];
  });
}

export async function publishDueAnnouncements() {
  const snap = await adminDb().collection("announcements").where("status", "==", "scheduled").get();
  const settings = await getSettings();
  const stamp = companyDateTime(settings.timezone);
  for (const doc of snap.docs) {
    const data = doc.data();
    if (!scheduleIsDue(String(data.publishAt ?? ""), stamp) || data.notified === true) continue;
    await createBulkNotifications(await audienceUserIds({ audience: String(data.audience ?? "all"), departmentId: String(data.departmentId ?? ""), employeeIds: Array.isArray(data.employeeIds) ? data.employeeIds.map(String) : [] }), {
      title: String(data.title ?? "Announcement"),
      body: String(data.body ?? "").slice(0, 180),
      type: "announcement",
      href: `/employee/announcements/${doc.id}`,
      dedupeKey: `announcement:${doc.id}`,
    });
    await doc.ref.set({ status: "published", active: true, notified: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }
}

export async function listAnnouncements(activeOnly: boolean) {
  await publishDueAnnouncements();
  const settings = await getSettings();
  const today = companyToday(settings.timezone);
  const snap = await adminDb().collection("announcements").get();
  return snap.docs
    .map((doc) => mapAnnouncement(doc.id, doc.data()))
    .filter((item) => {
      if (!activeOnly) return true;
      if (item.status !== "published") return false;
      return !item.expiresAt || item.expiresAt >= today;
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || Number(b.priority === "high") - Number(a.priority === "high") || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export function announcementForEmployee(item: { audience: string; departmentId: string; employeeIds: string[] }, departmentId: string, employeeId: string) {
  if (item.audience === "department") return item.departmentId === departmentId;
  if (item.audience === "employees") return item.employeeIds.includes(employeeId);
  return true;
}

export async function createAnnouncement(actor: SessionUser, input: AnnouncementInput) {
  const ref = adminDb().collection("announcements").doc();
  const published = input.status === "published";
  await ref.set({
    ...input,
    departmentId: input.departmentId ?? "",
    employeeIds: input.employeeIds ?? [],
    active: published,
    notified: published,
    authorId: actor.uid,
    authorName: actor.displayName,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  if (published) {
    await createBulkNotifications(await audienceUserIds(input), {
      title: input.title,
      body: input.body.slice(0, 180),
      type: "announcement",
      href: `/employee/announcements/${ref.id}`,
      dedupeKey: `announcement:${ref.id}`,
    });
  }
  await audit(actor, { action: published ? "announcement.publish" : "announcement.create", entity: "announcements", entityId: ref.id, summary: `${published ? "Published" : "Saved"} “${input.title}”.` });
  return { id: ref.id };
}

export async function updateAnnouncement(actor: SessionUser, id: string, input: Partial<Omit<AnnouncementInput, "status">> & { active?: boolean; status?: "draft" | "scheduled" | "published" | "archived" }) {
  const ref = adminDb().collection("announcements").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Announcement was not found.");
  const nextStatus = input.status ?? (input.active === false ? "archived" : input.active === true ? "published" : undefined);
  await ref.set({
    ...input,
    ...(nextStatus ? { status: nextStatus, active: nextStatus === "published" } : {}),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  const saved = (await ref.get()).data() ?? {};
  if (nextStatus === "published" && saved.notified !== true) {
    await ref.set({ notified: true }, { merge: true });
    await createBulkNotifications(await audienceUserIds({ audience: String(saved.audience ?? "all"), departmentId: String(saved.departmentId ?? ""), employeeIds: Array.isArray(saved.employeeIds) ? saved.employeeIds.map(String) : [] }), {
      title: String(saved.title ?? "Announcement"),
      body: String(saved.body ?? "").slice(0, 180),
      type: "announcement",
      href: `/employee/announcements/${id}`,
      dedupeKey: `announcement:${id}`,
    });
  }
  await audit(actor, { action: "announcement.update", entity: "announcements", entityId: id, summary: `Updated “${String(saved.title ?? id)}”.` });
}

export async function deleteAnnouncement(actor: SessionUser, id: string) {
  const ref = adminDb().collection("announcements").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Announcement was not found.");
  await ref.delete();
  await audit(actor, { action: "announcement.delete", entity: "announcements", entityId: id, summary: `Deleted “${String(snap.data()?.title ?? id)}”.` });
}

export function emptyBalance(employeeId: string, year: number): LeaveBalance {
  return mapBalance(employeeId, { year }, year);
}
