import "server-only";
import { randomBytes } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { companyYear } from "@/lib/time";
import type { AnnouncementInput, DepartmentInput, DesignationInput, EmployeeInput, ProfileInput, ShiftInput } from "@/lib/validators";
import type { Department, Designation, DirectoryUser, Employee, LeaveBalance, SessionUser, Shift, UserRole } from "@/types";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso, mapAttendance, mapBalance, mapDepartment, mapDesignation, mapEmployee, mapLeave, mapShift } from "@/lib/server/mappers";
import { notifyUser } from "@/lib/server/notify";
import { getSettings } from "@/lib/server/settings";

type OrgMaps = {
  departments: Map<string, Department>;
  designations: Map<string, Designation>;
  shifts: Map<string, Shift>;
};

function temporaryPassword() {
  return `Rk${randomBytes(5).toString("hex")}!9`;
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
  return {
    departments: [...org.departments.values()].sort((a, b) => a.name.localeCompare(b.name)),
    designations: [...org.designations.values()].sort((a, b) => a.name.localeCompare(b.name)),
    shifts: [...org.shifts.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

async function nextEmployeeCode() {
  const ref = adminDb().collection("counters").doc("employee");
  const seq = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const next = Number(snap.data()?.seq ?? 0) + 1;
    tx.set(ref, { seq: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return next;
  });
  return `EMP-${String(seq).padStart(4, "0")}`;
}

async function assertOrg(input: { departmentId?: string; designationId?: string; shiftId?: string }) {
  const org = await loadOrg();
  if (input.departmentId && !org.departments.get(input.departmentId)?.active) throw new ApiError(400, "Choose an active department.");
  if (input.designationId && !org.designations.get(input.designationId)?.active) throw new ApiError(400, "Choose an active designation.");
  if (input.shiftId && !org.shifts.get(input.shiftId)?.active) throw new ApiError(400, "Choose an active shift.");
  return org;
}

function balanceFor(policy: LeaveBalance["casual"] extends never ? never : { casual: number; sick: number; earned: number; unpaid: number }, year: number) {
  return {
    year,
    casual: { allocated: policy.casual, used: 0 },
    sick: { allocated: policy.sick, used: 0 },
    earned: { allocated: policy.earned, used: 0 },
    unpaid: { allocated: policy.unpaid, used: 0 },
    updatedAt: FieldValue.serverTimestamp(),
  };
}

export async function listEmployees(url: URL) {
  const status = url.searchParams.get("status") || "active";
  const departmentId = url.searchParams.get("departmentId") || "";
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const snap = await adminDb().collection("employees").orderBy("nameLower").limit(1000).get();
  const org = await loadOrg();
  let items = snap.docs.map((doc) => enrich(mapEmployee(doc.id, doc.data()), org));
  if (status !== "all") items = items.filter((item) => item.status === status);
  if (departmentId) items = items.filter((item) => item.departmentId === departmentId);
  if (q) {
    items = items.filter((item) =>
      item.nameLower.includes(q) ||
      item.employeeCode.toLowerCase().includes(q) ||
      item.email.toLowerCase().includes(q) ||
      item.mobile.includes(q),
    );
  }
  return { items };
}

export async function getEmployeeBundle(actor: SessionUser, id: string) {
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
  const attendance = attendanceSnap.docs
    .map((doc) => ({ ...mapAttendance(doc.id, doc.data()), departmentName: employee.departmentName }))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 90);
  const leaves = leaveSnap.docs
    .map((doc) => mapLeave(doc.id, doc.data()))
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  return {
    employee,
    shift: org.shifts.get(employee.shiftId) ?? null,
    balances: mapBalance(id, balanceSnap.data(), companyYear(settings.timezone)),
    attendance,
    leaves,
    timezone: settings.timezone,
  };
}

export async function createEmployee(actor: SessionUser, input: EmployeeInput) {
  const org = await assertOrg(input);
  const shift = org.shifts.get(input.shiftId);
  const settings = await getSettings();
  const employeeCode = await nextEmployeeCode();
  const password = temporaryPassword();
  const authUser = await adminAuth().createUser({
    email: input.email,
    password,
    displayName: input.fullName,
  });
  const ref = adminDb().collection("employees").doc();
  try {
    const batch = adminDb().batch();
    batch.set(ref, {
      ...input,
      employeeCode,
      nameLower: input.fullName.toLowerCase(),
      photoURL: "",
      photoPath: "",
      status: input.status ?? "active",
      authUid: authUser.uid,
      weeklyOff: input.weeklyOff.length ? input.weeklyOff : shift?.weeklyOff ?? [0],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdBy: actor.uid,
    });
    batch.set(adminDb().collection("users").doc(authUser.uid), {
      email: input.email,
      displayName: input.fullName,
      role: "employee",
      employeeId: ref.id,
      active: true,
      photoURL: "",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    batch.set(adminDb().collection("leaveBalances").doc(ref.id), balanceFor(settings.leavePolicy, companyYear(settings.timezone)));
    await batch.commit();
  } catch (error) {
    await adminAuth().deleteUser(authUser.uid).catch(() => undefined);
    throw error;
  }
  await audit(actor, { action: "employee.create", entity: "employees", entityId: ref.id, summary: `Added ${input.fullName} (${employeeCode}).` });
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
  const nextEmail = input.email ?? current.email;
  const nextStatus = input.status ?? current.status;
  await ref.set({
    ...input,
    nameLower: nextName.toLowerCase(),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  if (current.authUid) {
    await adminAuth().updateUser(current.authUid, {
      email: nextEmail,
      displayName: nextName,
      disabled: nextStatus !== "active",
    });
    await adminDb().collection("users").doc(current.authUid).set({
      email: nextEmail,
      displayName: nextName,
      active: nextStatus === "active",
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }
  await audit(actor, { action: "employee.update", entity: "employees", entityId: id, summary: `Updated ${nextName}.` });
  if (input.status && input.status !== current.status && current.authUid) {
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
  await ref.set({ photoURL, photoPath, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  if (current.authUid) {
    await adminDb().collection("users").doc(current.authUid).set({ photoURL, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }
  await audit(actor, { action: "employee.photo", entity: "employees", entityId: id, summary: `Updated the photo for ${current.fullName}.` });
  return { photoURL };
}

export async function removeEmployee(actor: SessionUser, id: string) {
  const ref = adminDb().collection("employees").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Employee was not found.");
  const current = mapEmployee(id, snap.data() ?? {});
  const attendance = await adminDb().collection("attendance").where("employeeId", "==", id).limit(1).get();
  if (!attendance.empty) {
    throw new ApiError(409, "This employee has attendance history. Deactivate the profile instead of deleting it.");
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
  await adminDb().collection("employees").doc(actor.employeeId).set({
    ...input,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await audit(actor, { action: "profile.update", entity: "employees", entityId: actor.employeeId, summary: "Updated own contact details." });
  return getEmployeeBundle(actor, actor.employeeId);
}

async function guardUnused(collection: "departments" | "designations" | "shifts", field: string, id: string, label: string) {
  const used = await adminDb().collection("employees").where(field, "==", id).limit(1).get();
  if (!used.empty) throw new ApiError(409, `Reassign employees before deleting this ${label}.`);
}

export async function createDepartment(actor: SessionUser, input: DepartmentInput) {
  const ref = adminDb().collection("departments").doc();
  await ref.set({ ...input, description: input.description ?? "", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  await audit(actor, { action: "department.create", entity: "departments", entityId: ref.id, summary: `Created department ${input.name}.` });
  return mapDepartment(ref.id, { ...input });
}

export async function updateDepartment(actor: SessionUser, id: string, input: Partial<DepartmentInput>) {
  const ref = adminDb().collection("departments").doc(id);
  if (!(await ref.get()).exists) throw new ApiError(404, "Department was not found.");
  await ref.set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, { action: "department.update", entity: "departments", entityId: id, summary: "Updated a department." });
  const snap = await ref.get();
  return mapDepartment(id, snap.data() ?? {});
}

export async function deleteDepartment(actor: SessionUser, id: string) {
  await guardUnused("departments", "departmentId", id, "department");
  await adminDb().collection("departments").doc(id).delete();
  await audit(actor, { action: "department.delete", entity: "departments", entityId: id, summary: "Deleted a department." });
}

export async function createDesignation(actor: SessionUser, input: DesignationInput) {
  const ref = adminDb().collection("designations").doc();
  await ref.set({ ...input, level: input.level ?? "", createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  await audit(actor, { action: "designation.create", entity: "designations", entityId: ref.id, summary: `Created designation ${input.name}.` });
  return mapDesignation(ref.id, { ...input });
}

export async function updateDesignation(actor: SessionUser, id: string, input: Partial<DesignationInput>) {
  const ref = adminDb().collection("designations").doc(id);
  if (!(await ref.get()).exists) throw new ApiError(404, "Designation was not found.");
  await ref.set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, { action: "designation.update", entity: "designations", entityId: id, summary: "Updated a designation." });
  const snap = await ref.get();
  return mapDesignation(id, snap.data() ?? {});
}

export async function deleteDesignation(actor: SessionUser, id: string) {
  await guardUnused("designations", "designationId", id, "designation");
  await adminDb().collection("designations").doc(id).delete();
  await audit(actor, { action: "designation.delete", entity: "designations", entityId: id, summary: "Deleted a designation." });
}

export async function createShift(actor: SessionUser, input: ShiftInput) {
  const ref = adminDb().collection("shifts").doc();
  await ref.set({ ...input, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  await audit(actor, { action: "shift.create", entity: "shifts", entityId: ref.id, summary: `Created shift ${input.name}.` });
  return mapShift(ref.id, { ...input });
}

export async function updateShift(actor: SessionUser, id: string, input: Partial<ShiftInput>) {
  const ref = adminDb().collection("shifts").doc(id);
  if (!(await ref.get()).exists) throw new ApiError(404, "Shift was not found.");
  await ref.set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, { action: "shift.update", entity: "shifts", entityId: id, summary: "Updated a shift." });
  const snap = await ref.get();
  return mapShift(id, snap.data() ?? {});
}

export async function deleteShift(actor: SessionUser, id: string) {
  await guardUnused("shifts", "shiftId", id, "shift");
  await adminDb().collection("shifts").doc(id).delete();
  await audit(actor, { action: "shift.delete", entity: "shifts", entityId: id, summary: "Deleted a shift." });
}

export async function assignShift(actor: SessionUser, id: string, employeeIds: string[]) {
  const shiftSnap = await adminDb().collection("shifts").doc(id).get();
  if (!shiftSnap.exists) throw new ApiError(404, "Shift was not found.");
  const batch = adminDb().batch();
  employeeIds.forEach((employeeId) => {
    batch.set(adminDb().collection("employees").doc(employeeId), {
      shiftId: id,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  });
  await batch.commit();
  await audit(actor, { action: "shift.assign", entity: "shifts", entityId: id, summary: `Assigned ${employeeIds.length} employee(s) to ${shiftSnap.data()?.name}.` });
}

export async function listUsers(): Promise<DirectoryUser[]> {
  const snap = await adminDb().collection("users").get();
  return snap.docs
    .map((doc) => {
      const data = doc.data();
      return {
        uid: doc.id,
        email: String(data.email ?? ""),
        displayName: String(data.displayName ?? ""),
        role: data.role as UserRole,
        employeeId: data.employeeId ? String(data.employeeId) : null,
        active: data.active !== false,
        photoURL: String(data.photoURL ?? ""),
        createdAt: iso(data.createdAt),
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export async function updateUser(actor: SessionUser, uid: string, input: {
  role?: UserRole;
  active?: boolean;
  displayName?: string;
  employeeId?: string | null;
}) {
  if (actor.uid === uid && input.role && input.role !== actor.role) {
    throw new ApiError(403, "You cannot change your own role.");
  }
  if (actor.uid === uid && input.active === false) throw new ApiError(403, "You cannot disable your own account.");
  const ref = adminDb().collection("users").doc(uid);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "User was not found.");
  const currentRole = snap.data()?.role as UserRole;
  if (input.role === "employee") {
    if (!input.employeeId) throw new ApiError(400, "Link an employee profile before assigning the employee role.");
    const employee = await adminDb().collection("employees").doc(input.employeeId).get();
    if (!employee.exists) throw new ApiError(400, "That employee profile does not exist.");
  }
  if (currentRole === "super_admin" && (input.role && input.role !== "super_admin" || input.active === false)) {
    const admins = await adminDb().collection("users").where("role", "==", "super_admin").get();
    const activeAdmins = admins.docs.filter((doc) => doc.id !== uid && doc.data().active !== false);
    if (activeAdmins.length === 0) throw new ApiError(409, "Keep at least one active super administrator.");
  }
  await ref.set({
    ...(input.role ? { role: input.role } : {}),
    ...(input.active != null ? { active: input.active } : {}),
    ...(input.displayName ? { displayName: input.displayName } : {}),
    ...(input.employeeId !== undefined ? { employeeId: input.employeeId } : {}),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  if (input.active != null) await adminAuth().updateUser(uid, { disabled: !input.active });
  await audit(actor, { action: "user.update", entity: "users", entityId: uid, summary: `Updated account ${snap.data()?.email ?? uid}.` });
}

export async function resetPassword(actor: SessionUser, uid: string, password: string) {
  if (actor.role !== "super_admin" && uid !== actor.uid) {
    const target = await adminDb().collection("users").doc(uid).get();
    const role = target.data()?.role as UserRole | undefined;
    if (role === "super_admin" || role === "hr_admin") {
      throw new ApiError(403, "Only a super administrator can reset another administrator password.");
    }
  }
  await adminAuth().updateUser(uid, { password });
  await audit(actor, { action: "user.password", entity: "users", entityId: uid, summary: "Reset an account password." });
}

export async function listAnnouncements(activeOnly: boolean) {
  const snap = await adminDb().collection("announcements").get();
  return snap.docs
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        title: String(data.title ?? ""),
        body: String(data.body ?? ""),
        audience: (data.audience === "department" ? "department" : "all") as "all" | "department",
        departmentId: String(data.departmentId ?? ""),
        pinned: data.pinned === true,
        active: data.active !== false,
        authorId: String(data.authorId ?? ""),
        authorName: String(data.authorName ?? ""),
        createdAt: iso(data.createdAt),
        updatedAt: iso(data.updatedAt),
      };
    })
    .filter((item) => (activeOnly ? item.active : true))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export async function createAnnouncement(actor: SessionUser, input: AnnouncementInput) {
  const ref = adminDb().collection("announcements").doc();
  await ref.set({
    ...input,
    departmentId: input.departmentId ?? "",
    active: true,
    authorId: actor.uid,
    authorName: actor.displayName,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  const employees = await adminDb().collection("employees").where("status", "==", "active").get();
  await Promise.all(employees.docs.map(async (doc) => {
    const data = doc.data();
    if (input.audience === "department" && data.departmentId !== input.departmentId) return;
    await notifyUser(data.authUid ? String(data.authUid) : null, {
      title: input.title,
      body: input.body.slice(0, 180),
      type: "announcement",
      href: "/employee/notifications",
    });
  }));
  await audit(actor, { action: "announcement.create", entity: "announcements", entityId: ref.id, summary: `Published “${input.title}”.` });
  return { id: ref.id };
}

export async function updateAnnouncement(actor: SessionUser, id: string, input: Partial<AnnouncementInput> & { active?: boolean }) {
  const ref = adminDb().collection("announcements").doc(id);
  if (!(await ref.get()).exists) throw new ApiError(404, "Announcement was not found.");
  await ref.set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await audit(actor, { action: "announcement.update", entity: "announcements", entityId: id, summary: "Updated an announcement." });
}

export function emptyBalance(employeeId: string, year: number): LeaveBalance {
  return mapBalance(employeeId, { year }, year);
}
