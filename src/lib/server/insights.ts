import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { formatMinutes } from "@/lib/utils";
import { WEEKDAY_NAMES } from "@/lib/labels";
import { addDays, companyBusinessDate, companyToday, eachDate, formatCompanyDate, formatCompanyDateTime, formatCompanyTime, formatMonthLabel, leaveYear, minutesFromClock, monthStart, shiftMonths, upcomingAnniversary, weekdayFromDateString, zonedParts } from "@/lib/time";
import type { AttendanceRecord, CompanySettings, Employee, LeaveApplication, ReportTable, SessionUser, Shift } from "@/types";
import { listAudit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso, mapAttendance, mapBalance, mapDepartment, mapEmployee, mapLeave, mapShift } from "@/lib/server/mappers";
import { announcementForEmployee, getEmployeeBundle, listAnnouncements } from "@/lib/server/people";
import { holidayNextDate, holidayOccurrence } from "@/lib/holiday";
import { holidayOn, mapAssignment, mapHoliday, shiftIdOn, type HolidayRule, type ShiftAssignmentRecord } from "@/lib/server/policies";
import { getSettings } from "@/lib/server/settings";

export type DayKind = "present" | "late" | "half_day" | "absent" | "on_leave" | "weekly_off" | "holiday" | "incomplete";

export type Workspace = {
  settings: CompanySettings;
  employees: Employee[];
  attendance: Map<string, AttendanceRecord>;
  leaves: Map<string, LeaveApplication[]>;
  shifts: Map<string, Shift>;
  departments: Map<string, string>;
  holidays: HolidayRule[];
  assignments: ShiftAssignmentRecord[];
  today: string;
  now: Date;
};

function monthEnd(date: string) {
  return addDays(shiftMonths(monthStart(date), 1), -1);
}

function isCalendarDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export async function loadWorkspace(from: string, to: string): Promise<Workspace> {
  const settings = await getSettings();
  const [employeesSnap, attendanceSnap, leaveSnap, departmentSnap, shiftSnap, holidaySnap, assignmentSnap] = await Promise.all([
    adminDb().collection("employees").get(),
    adminDb().collection("attendance").where("date", ">=", from).where("date", "<=", to).get(),
    adminDb().collection("leaveApplications").where("status", "==", "approved").get(),
    adminDb().collection("departments").get(),
    adminDb().collection("shifts").get(),
    adminDb().collection("holidays").get(),
    adminDb().collection("shiftAssignments").get(),
  ]);
  const leaves = new Map<string, LeaveApplication[]>();
  leaveSnap.docs.forEach((doc) => {
    const leave = mapLeave(doc.id, doc.data());
    if (leave.endDate < from || leave.startDate > to) return;
    const list = leaves.get(leave.employeeId) ?? [];
    list.push(leave);
    leaves.set(leave.employeeId, list);
  });
  return {
    settings,
    employees: employeesSnap.docs.map((doc) => mapEmployee(doc.id, doc.data())),
    attendance: new Map(attendanceSnap.docs.map((doc) => {
      const record = mapAttendance(doc.id, doc.data());
      return [`${record.employeeId}_${record.date}`, record];
    })),
    leaves,
    shifts: new Map(shiftSnap.docs.map((doc) => [doc.id, mapShift(doc.id, doc.data())])),
    departments: new Map(departmentSnap.docs.map((doc) => [doc.id, mapDepartment(doc.id, doc.data()).name])),
    holidays: holidaySnap.docs.map((doc) => mapHoliday(doc.id, doc.data())),
    assignments: assignmentSnap.docs.map((doc) => mapAssignment(doc.id, doc.data())),
    today: companyBusinessDate(settings.timezone, settings.dayBoundary),
    now: new Date(),
  };
}

function shiftStarted(shift: Shift, settings: CompanySettings, now: Date) {
  const parts = zonedParts(now, settings.timezone);
  const nowMin = parts.hour * 60 + parts.minute;
  const start = minutesFromClock(shift.startTime);
  return nowMin >= start + shift.graceMinutes;
}

function shiftEnded(shift: Shift, settings: CompanySettings, now: Date) {
  const parts = zonedParts(now, settings.timezone);
  const nowMin = parts.hour * 60 + parts.minute;
  const start = minutesFromClock(shift.startTime);
  const end = minutesFromClock(shift.endTime);
  if (end <= start) return nowMin >= end && nowMin < start;
  return nowMin >= end;
}

export function classify(employee: Employee, date: string, workspace: Workspace): DayKind | null {
  if (employee.joiningDate && date < employee.joiningDate) return null;
  const record = workspace.attendance.get(`${employee.id}_${date}`);
  if (employee.status === "terminated" && !record) return null;
  if (record) {
    const shift = shiftFor(employee, date, workspace);
    const ended = date < workspace.today || (shift ? shiftEnded(shift, workspace.settings, workspace.now) : true);
    if (record.statusOverride && record.status !== "incomplete") return record.status;
    if (record.openSession && ended) return "incomplete";
    if (record.status === "late" || record.status === "half_day" || record.status === "absent" || record.status === "holiday" || record.status === "incomplete") return record.status;
    return "present";
  }
  if (holidayOn(workspace.holidays, employee.departmentId, date)) return "holiday";
  const weekday = weekdayFromDateString(date);
  if (!workspace.settings.workingDays.includes(weekday)) return "weekly_off";
  const shift = shiftFor(employee, date, workspace);
  const offs = employee.weeklyOff.length ? employee.weeklyOff : shift?.weeklyOff ?? [];
  if (offs.includes(weekday)) return "weekly_off";
  const covered = (workspace.leaves.get(employee.id) ?? []).some((leave) => leave.startDate <= date && date <= leave.endDate);
  if (covered) return "on_leave";
  if (employee.status !== "active") return null;
  if (date === workspace.today) {
    if (shift && !shiftStarted(shift, workspace.settings, workspace.now)) return null;
  }
  if (date > workspace.today) return null;
  return "absent";
}

function shiftFor(employee: Employee, date: string, workspace: Workspace) {
  return workspace.shifts.get(shiftIdOn(workspace.assignments, employee.id, date, employee.shiftId));
}

function peopleFor(workspace: Workspace) {
  return workspace.employees.filter((employee) => employee.status !== "terminated");
}

export async function dashboardSummary(actor: SessionUser, dateInput?: string | null, departmentId = "") {
  const settings = await getSettings();
  const businessToday = companyBusinessDate(settings.timezone, settings.dayBoundary);
  const date = dateInput && /^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? dateInput : businessToday;
  if (!isCalendarDate(date)) throw new ApiError(400, "Choose a valid date.");
  if (date > businessToday) throw new ApiError(400, "Choose today or an earlier attendance day.");
  const from = monthStart(shiftMonths(date, -5));
  const workspace = await loadWorkspace(from, date);
  if (departmentId && !workspace.departments.has(departmentId)) throw new ApiError(400, "Choose a department from the list.");
  const roster = workspace.employees.filter((employee) => (!departmentId || employee.departmentId === departmentId) && employee.status !== "terminated");
  const active = roster.filter((employee) => employee.status === "active");
  const counts = { present: 0, late: 0, half_day: 0, absent: 0, on_leave: 0, incomplete: 0 };
  active.forEach((employee) => {
    const kind = classify(employee, date, workspace);
    if (kind && kind in counts) counts[kind as keyof typeof counts] += 1;
  });
  const scheduled = counts.present + counts.incomplete + counts.late + counts.half_day + counts.absent;
  const attended = counts.present + counts.incomplete + counts.late + counts.half_day;

  const weekly = eachDate(addDays(date, -6), date).map((day) => {
    const bucket = { present: 0, late: 0, halfDay: 0, absent: 0 };
    active.forEach((employee) => {
      const kind = classify(employee, day, workspace);
      if (kind === "present" || kind === "incomplete") bucket.present += 1;
      else if (kind === "late") bucket.late += 1;
      else if (kind === "half_day") bucket.halfDay += 1;
      else if (kind === "absent") bucket.absent += 1;
    });
    return { date: day, label: formatCompanyDate(day).replace(/ \d{4}$/, ""), ...bucket };
  });

  const monthly = [];
  for (let index = 5; index >= 0; index -= 1) {
    const cursor = shiftMonths(date, -index);
    const start = monthStart(cursor);
    const end = cursor.slice(0, 7) === date.slice(0, 7) ? date : monthEnd(cursor);
    const bucket = { present: 0, late: 0, halfDay: 0, absent: 0 };
    for (const day of eachDate(start, end)) {
      active.forEach((employee) => {
        const kind = classify(employee, day, workspace);
        if (kind === "present" || kind === "incomplete") bucket.present += 1;
        else if (kind === "late") bucket.late += 1;
        else if (kind === "half_day") bucket.halfDay += 1;
        else if (kind === "absent") bucket.absent += 1;
      });
    }
    monthly.push({ month: formatMonthLabel(start.slice(0, 7)), ...bucket });
  }

  const departmentCounts = new Map<string, number>();
  active.forEach((employee) => {
    const name = workspace.departments.get(employee.departmentId) ?? "Unassigned";
    departmentCounts.set(name, (departmentCounts.get(name) ?? 0) + 1);
  });

  const todayRecords = [...workspace.attendance.values()].filter((record) => record.date === date);
  const byId = new Map(workspace.employees.map((employee) => [employee.id, employee]));
  const celebrations = active.flatMap((employee) => {
    const items: { name: string; photoURL: string; kind: string; date: string }[] = [];
    const birthday = upcomingAnniversary(employee.dateOfBirth, date, 21);
    if (birthday) items.push({ name: employee.fullName, photoURL: employee.photoURL, kind: "Birthday", date: birthday });
    const anniversary = upcomingAnniversary(employee.joiningDate, date, 21);
    if (anniversary && anniversary.slice(0, 4) !== employee.joiningDate.slice(0, 4)) {
      items.push({ name: employee.fullName, photoURL: employee.photoURL, kind: "Work anniversary", date: anniversary });
    }
    return items;
  }).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);

  const [recentEmployeesSnap, recentAttendanceSnap, pendingLeaveSnap, payrollRun, previousPayrollRun, announcementSnap, auditSnap] = await Promise.all([
    adminDb().collection("employees").orderBy("createdAt", "desc").limit(5).get(),
    adminDb().collection("attendance").orderBy("createdAt", "desc").limit(8).get(),
    adminDb().collection("leaveApplications").where("status", "in", ["pending", "info_requested"]).limit(200).get(),
    adminDb().collection("payrollRuns").doc(date.slice(0, 7)).get(),
    adminDb().collection("payrollRuns").doc(shiftMonths(date, -1).slice(0, 7)).get(),
    adminDb().collection("announcements").orderBy("createdAt", "desc").limit(12).get(),
    adminDb().collection("auditLogs").orderBy("createdAt", "desc").limit(12).get(),
  ]);
  const yesterday = addDays(date, -1);
  const previous = { present: 0, absent: 0, attended: 0, scheduled: 0 };
  active.forEach((employee) => {
    const kind = classify(employee, yesterday, workspace);
    if (kind === "present" || kind === "incomplete") previous.present += 1;
    else if (kind === "absent") previous.absent += 1;
    if (kind === "present" || kind === "incomplete" || kind === "late" || kind === "half_day") previous.attended += 1;
    if (kind === "present" || kind === "incomplete" || kind === "late" || kind === "half_day" || kind === "absent") previous.scheduled += 1;
  });
  const pendingLeaves = pendingLeaveSnap.docs.filter((doc) => !departmentId || doc.data().departmentId === departmentId).length;
  const payroll = payrollRun.data();
  let monthlyPayroll: number | null = payroll ? Number(payroll.net ?? 0) : null;
  let payrollScope = payroll ? "Stored company net. This is not a new calculation." : "No payroll run is stored for this month.";
  let pendingPayrollApprovals = payroll?.status === "PENDING_APPROVAL" ? Number(payroll.employeeCount ?? 0) : 0;
  if (departmentId && payroll) {
    const records = await adminDb().collection("payrollRecords").where("period", "==", date.slice(0, 7)).limit(500).get();
    if (records.size === 500) {
      monthlyPayroll = null;
      pendingPayrollApprovals = 0;
      payrollScope = "Department pay is hidden because this month has too many records to total safely.";
    } else {
      const rows = records.docs.map((doc) => doc.data()).filter((item) => item.departmentId === departmentId && !item.error);
      monthlyPayroll = Math.round(rows.reduce((sum, item) => sum + Number(item.net ?? 0), 0) * 100) / 100;
      pendingPayrollApprovals = rows.filter((item) => item.status === "PENDING_APPROVAL").length;
      payrollScope = "Stored net for the selected department.";
    }
  }
  const upcomingHolidays = workspace.holidays.flatMap((holiday) => {
    const next = holidayNextDate(holiday, date);
    if (!next || next > addDays(date, 30)) return [];
    if (departmentId && holiday.scope === "department" && holiday.departmentId !== departmentId) return [];
    const scope = holiday.scope === "department" ? workspace.departments.get(holiday.departmentId) ?? "Department" : "Company";
    return [{ name: holiday.name, date: next, scope }];
  }).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  const activity = auditSnap.docs.map((doc) => doc.data()).filter((item) => {
    const action = String(item.action ?? "");
    return actor.role !== "hr_admin" || (!action.startsWith("auth.") && !action.startsWith("user.password"));
  }).slice(0, 5).map((item) => ({
    summary: String(item.summary ?? ""),
    actorName: String(item.actorName ?? ""),
    action: String(item.action ?? ""),
    createdAt: iso(item.createdAt),
  }));

  return {
    timezone: settings.timezone,
    companyName: settings.companyName,
    date,
    stats: {
      totalEmployees: roster.length,
      activeEmployees: active.length,
      inactiveEmployees: roster.filter((employee) => employee.status === "inactive").length,
      presentToday: counts.present + counts.incomplete,
      halfDayToday: counts.half_day,
      absentToday: counts.absent,
      onLeave: counts.on_leave,
      lateArrivals: counts.late,
      attendancePercentage: scheduled ? Math.round((attended / scheduled) * 1000) / 10 : null,
      pendingLeaves,
      pendingLeavesCapped: pendingLeaveSnap.size === 200,
      monthlyPayroll,
      payrollStatus: payroll ? String(payroll.status ?? "DRAFT") : "NOT_STARTED",
      payrollScope,
      pendingPayrollApprovals,
      previousPresent: previous.scheduled ? previous.present : null,
      previousAbsent: previous.scheduled ? previous.absent : null,
      previousAttendance: previous.scheduled ? Math.round((previous.attended / previous.scheduled) * 1000) / 10 : null,
      previousPayroll: !departmentId && previousPayrollRun.exists ? Number(previousPayrollRun.data()?.net ?? 0) : null,
    },
    shifts: {
      active: [...workspace.shifts.values()].filter((shift) => shift.active).length,
      assigned: active.filter((employee) => Boolean(shiftFor(employee, date, workspace))).length,
    },
    weekly,
    monthly,
    departments: [...departmentCounts.entries()].map(([name, count]) => ({ name, count })),
    recentAttendance: recentAttendanceSnap.docs.map((doc) => mapAttendance(doc.id, doc.data())).filter((record) => !departmentId || record.departmentId === departmentId),
    recentEmployees: recentEmployeesSnap.docs.map((doc) => {
      const employee = mapEmployee(doc.id, doc.data());
      return { ...employee, departmentName: workspace.departments.get(employee.departmentId) ?? "—" };
    }).filter((employee) => !departmentId || employee.departmentId === departmentId),
    currentlyPresent: todayRecords.filter((record) => record.openSession && (!departmentId || record.departmentId === departmentId)).map((record) => ({
      ...record,
      photoURL: byId.get(record.employeeId)?.photoURL ?? "",
      departmentName: workspace.departments.get(record.departmentId) ?? "—",
    })),
    celebrations,
    upcomingHolidays,
    announcements: announcementSnap.docs.flatMap((doc) => {
      const item = doc.data();
      const status = String(item.status ?? (item.active === false ? "archived" : "published"));
      const expires = String(item.expiresAt ?? "");
      if (status !== "published" || (expires && expires < date)) return [];
      if (departmentId && item.audience === "department" && item.departmentId !== departmentId) return [];
      return [{ id: doc.id, title: String(item.title ?? ""), createdAt: iso(item.createdAt) }];
    }).slice(0, 4),
    activity,
  };
}

export async function attendanceRegister(dateInput?: string | null) {
  const settings = await getSettings();
  const date = dateInput && /^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? dateInput : companyToday(settings.timezone);
  const workspace = await loadWorkspace(date, date);
  const designationSnap = await adminDb().collection("designations").get();
  const designations = new Map(designationSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "—")]));
  const rows = workspace.employees.flatMap((employee) => {
    const kind = classify(employee, date, workspace);
    if (!kind) return [];
    const record = workspace.attendance.get(`${employee.id}_${date}`);
    const shift = shiftFor(employee, date, workspace);
    const verified = record?.verification.identityMatched === true && record.verification.livenessPassed === true;
    return [{
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      employeeName: employee.fullName,
      photoURL: employee.photoURL,
      departmentId: employee.departmentId,
      departmentName: workspace.departments.get(employee.departmentId) ?? "—",
      designationId: employee.designationId,
      designationName: designations.get(employee.designationId) ?? "—",
      shiftId: shift?.id ?? employee.shiftId,
      shiftName: shift?.name ?? "—",
      checkInAt: record?.checkInAt ?? null,
      checkOutAt: record?.checkOutAt ?? null,
      workMinutes: record?.workMinutes ?? null,
      lateMinutes: record?.lateMinutes ?? 0,
      earlyMinutes: record?.earlyMinutes ?? 0,
      overtimeMinutes: record?.overtimeMinutes ?? 0,
      status: kind,
      source: record?.source === "manual" ? "Manual" : record ? "Kiosk" : "—",
      remark: record?.correction?.reason ?? "",
      openSession: record?.openSession === true,
      verification: verified ? "Verified" : record?.verification.provider === "manual" ? "HR correction" : record?.verification.provider === "http" ? "Not verified" : record ? "Audit only" : "—",
    }];
  });
  const attended = rows.filter((row) => ["present", "late", "half_day", "incomplete"].includes(row.status));
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour: `${String(hour).padStart(2, "0")}:00`, count: 0 }));
  rows.forEach((row) => {
    if (!row.checkInAt) return;
    const hour = zonedParts(new Date(row.checkInAt), settings.timezone).hour;
    hourly[hour].count += 1;
  });
  const departments = new Map<string, { present: number; absent: number }>();
  rows.forEach((row) => {
    const bucket = departments.get(row.departmentName) ?? { present: 0, absent: 0 };
    if (row.status === "absent") bucket.absent += 1;
    else if (attended.some((item) => item.employeeId === row.employeeId)) bucket.present += 1;
    departments.set(row.departmentName, bucket);
  });
  const scheduled = rows.filter((row) => !["weekly_off", "holiday", "on_leave"].includes(row.status)).length;
  return {
    date,
    timezone: settings.timezone,
    stats: {
      totalEmployees: rows.length,
      presentToday: rows.filter((row) => row.status === "present" || row.status === "incomplete").length,
      absentToday: rows.filter((row) => row.status === "absent").length,
      onLeave: rows.filter((row) => row.status === "on_leave").length,
      lateArrivals: rows.filter((row) => row.lateMinutes > 0).length,
      halfDay: rows.filter((row) => row.status === "half_day").length,
      earlyDepartures: rows.filter((row) => row.earlyMinutes > 0).length,
      checkedOut: rows.filter((row) => Boolean(row.checkOutAt)).length,
      inside: rows.filter((row) => row.openSession).length,
      attendancePercentage: scheduled ? Math.round((attended.length / scheduled) * 1000) / 10 : 0,
    },
    hourly: hourly.filter((item) => item.count > 0),
    departments: [...departments.entries()].map(([name, bucket]) => ({ name, ...bucket })),
    inside: rows.filter((row) => row.openSession),
    recentIn: [...rows].filter((row) => row.checkInAt).sort((a, b) => (b.checkInAt ?? "").localeCompare(a.checkInAt ?? "")).slice(0, 8),
    recentOut: [...rows].filter((row) => row.checkOutAt).sort((a, b) => (b.checkOutAt ?? "").localeCompare(a.checkOutAt ?? "")).slice(0, 8),
    late: rows.filter((row) => row.lateMinutes > 0),
    early: rows.filter((row) => row.earlyMinutes > 0),
    rows,
  };
}

export async function employeeAttendance(employeeId: string, from: string, to: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    throw new ApiError(400, "Choose a valid date range.");
  }
  if (eachDate(from, to).length > 370) throw new ApiError(400, "Choose a range of one year or less.");
  const workspace = await loadWorkspace(from, to);
  const employee = workspace.employees.find((item) => item.id === employeeId);
  if (!employee) throw new ApiError(404, "Employee was not found.");
  const designation = await adminDb().collection("designations").doc(employee.designationId).get();
  const days = eachDate(from, to).flatMap((date) => {
    const kind = classify(employee, date, workspace);
    if (!kind) return [];
    const record = workspace.attendance.get(`${employee.id}_${date}`);
    const label = (status: string) => status === "face_verified" ? "Face verified" : status === "hr_verified" ? "Confirmed by HR" : status === "unverified" ? "Recorded, not face-verified" : "No selfie";
    const verification = record
      ? `In: ${label(record.checkInVerificationStatus)}${record.checkOutAt ? ` · Out: ${label(record.checkOutVerificationStatus)}` : ""}`
      : "—";
    return [{
      date,
      attendanceId: record?.id ?? "",
      status: kind,
      checkInAt: record?.checkInAt ?? null,
      checkOutAt: record?.checkOutAt ?? null,
      workMinutes: record?.workMinutes ?? null,
      lateMinutes: record?.lateMinutes ?? 0,
      earlyMinutes: record?.earlyMinutes ?? 0,
      overtimeMinutes: record?.overtimeMinutes ?? 0,
      verification,
      checkInEvidence: record?.checkInEvidence ?? false,
      checkOutEvidence: record?.checkOutEvidence ?? false,
      checkInVerificationStatus: record?.checkInVerificationStatus ?? "none",
      checkOutVerificationStatus: record?.checkOutVerificationStatus ?? "none",
    }];
  });
  const counted = days.filter((day) => day.date <= workspace.today);
  const sum = (status: string) => counted.filter((day) => day.status === status).length;
  const work = counted.reduce((total, day) => total + (day.workMinutes ?? 0), 0);
  const overtime = counted.reduce((total, day) => total + day.overtimeMinutes, 0);
  const scheduled = counted.filter((day) => !["weekly_off", "holiday", "on_leave"].includes(day.status)).length;
  const attended = counted.filter((day) => ["present", "late", "half_day", "incomplete"].includes(day.status)).length;
  const correctionSnap = await adminDb().collection("attendanceCorrections").where("employeeId", "==", employeeId).get();
  const corrections = correctionSnap.docs.flatMap((doc) => {
    const data = doc.data();
    const date = String(data.date ?? "");
    if (date < from || date > to) return [];
    return [{
      id: doc.id,
      date,
      reason: String(data.reason ?? ""),
      note: String(data.note ?? ""),
      actorName: String(data.actorName ?? ""),
      at: iso(data.createdAt),
      beforeStatus: String((data.before as { status?: string } | undefined)?.status ?? ""),
      afterStatus: String((data.after as { status?: string } | undefined)?.status ?? ""),
    }];
  }).sort((a, b) => b.date.localeCompare(a.date) || String(b.at).localeCompare(String(a.at)));
  return {
    timezone: workspace.settings.timezone,
    manualVerificationFallback: workspace.settings.attendanceDevice.manualVerificationFallback,
    employee: {
      id: employee.id,
      fullName: employee.fullName,
      employeeCode: employee.employeeCode,
      photoURL: employee.photoURL,
      departmentName: workspace.departments.get(employee.departmentId) ?? "—",
      designationName: String(designation.data()?.name ?? "—"),
      shiftName: (() => { const shift = shiftFor(employee, to, workspace); return shift ? `${shift.name} · ${shift.startTime}–${shift.endTime}` : "—"; })(),
    },
    summary: {
      present: sum("present") + sum("incomplete"),
      absent: sum("absent"),
      leave: sum("on_leave"),
      late: counted.filter((day) => day.lateMinutes > 0).length,
      early: counted.filter((day) => day.earlyMinutes > 0).length,
      halfDay: sum("half_day"),
      weeklyOff: sum("weekly_off"),
      holiday: sum("holiday"),
      workMinutes: work,
      overtimeMinutes: overtime,
      attendancePercentage: scheduled ? Math.round((attended / scheduled) * 1000) / 10 : 0,
    },
    days,
    corrections,
  };
}

export async function portalHome(actor: SessionUser, month = "") {
  if (!actor.employeeId) throw new ApiError(404, "No employee profile is linked to this login.");
  const bundle = await getEmployeeBundle(actor, actor.employeeId);
  const today = companyToday(bundle.timezone);
  const focus = /^\d{4}-\d{2}$/.test(month) ? `${month}-01` : today;
  const start = monthStart(focus);
  const end = monthEnd(focus);
  const settings = await getSettings();
  const attendanceSnap = await adminDb().collection("attendance").where("employeeId", "==", actor.employeeId).get();
  const monthRecords = attendanceSnap.docs.map((doc) => mapAttendance(doc.id, doc.data())).filter((record) => record.date >= start && record.date <= end);
  const attendance = new Map(monthRecords.map((record) => [`${record.employeeId}_${record.date}`, record]));
  const leaves = new Map<string, LeaveApplication[]>();
  leaves.set(actor.employeeId, bundle.leaves.filter((leave) => leave.status === "approved"));
  const [holidaySnap, shiftSnap, assignmentSnap] = await Promise.all([
    adminDb().collection("holidays").get(),
    adminDb().collection("shifts").get(),
    adminDb().collection("shiftAssignments").where("employeeId", "==", actor.employeeId).get(),
  ]);
  const workspace: Workspace = {
    settings,
    employees: [bundle.employee],
    attendance,
    leaves,
    shifts: new Map(shiftSnap.docs.map((doc) => [doc.id, mapShift(doc.id, doc.data())])),
    departments: new Map([[bundle.employee.departmentId, bundle.employee.departmentName ?? "—"]]),
    holidays: holidaySnap.docs.map((doc) => mapHoliday(doc.id, doc.data())),
    assignments: assignmentSnap.docs.map((doc) => mapAssignment(doc.id, doc.data())),
    today,
    now: new Date(),
  };
  const calendar = eachDate(start, end).map((date) => {
    const record = attendance.get(`${actor.employeeId}_${date}`);
    return {
      date,
      status: date > today ? "upcoming" : classify(bundle.employee, date, workspace) ?? "empty",
      checkInAt: record?.checkInAt ?? null,
      checkOutAt: record?.checkOutAt ?? null,
      workMinutes: record?.workMinutes ?? null,
    };
  });
  const monthDays = calendar.filter((day) => day.date <= today && day.date >= start);
  const count = (status: string) => monthDays.filter((day) => day.status === status).length;
  const todayRecord = monthRecords.find((record) => record.date === today) ?? bundle.attendance.find((record) => record.date === today) ?? null;
  const attended = count("present") + count("late") + count("half_day");
  const scheduled = attended + count("absent");
  const remainingLeave = (["casual", "sick", "earned"] as const).reduce((sum, type) => sum + Math.max(0, bundle.balances[type].allocated - bundle.balances[type].used), 0);
  const announcements = (await listAnnouncements(true))
    .filter((item) => announcementForEmployee(item, bundle.employee.departmentId, bundle.employee.id))
    .slice(0, 4);
  return {
    timezone: bundle.timezone,
    todayDate: today,
    employee: bundle.employee,
    shift: bundle.shift,
    balances: bundle.balances,
    today: todayRecord,
    todayStatus: classify(bundle.employee, today, workspace) ?? "empty",
    month: {
      present: count("present"),
      late: count("late"),
      halfDay: count("half_day"),
      absent: count("absent"),
      leave: count("on_leave"),
      attendancePercentage: scheduled ? Math.round((attended / scheduled) * 1000) / 10 : 0,
      remainingLeave,
      workMinutes: monthRecords.filter((record) => record.date <= today).reduce((sum, record) => sum + (record.workMinutes ?? 0), 0),
      overtimeMinutes: monthRecords.filter((record) => record.date <= today).reduce((sum, record) => sum + record.overtimeMinutes, 0),
    },
    monthLabel: formatMonthLabel(start),
    calendar,
    announcements,
    upcomingHolidays: workspace.holidays.flatMap((holiday) => {
      const date = holidayNextDate(holiday, today);
      if (!date || date > addDays(today, 30)) return [];
      if (holiday.scope === "department" && holiday.departmentId !== bundle.employee.departmentId) return [];
      return [{ name: holiday.name, date }];
    }).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5),
    payslip: await latestPayslip(actor.employeeId),
    pendingLeave: bundle.leaves.filter((leave) => leave.status === "pending" || leave.status === "info_requested").length,
    upcomingShift: (() => {
      const next = workspace.assignments.filter((item) => item.employeeId === actor.employeeId && item.effectiveDate > today).sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))[0];
      if (!next) return null;
      const shift = workspace.shifts.get(next.shiftId);
      return shift ? { date: next.effectiveDate, name: shift.name, startTime: shift.startTime, endTime: shift.endTime } : null;
    })(),
  };
}

async function latestPayslip(employeeId: string) {
  const snap = await adminDb().collection("payrollRecords").where("employeeId", "==", employeeId).limit(24).get();
  const item = snap.docs.map((doc) => doc.data()).filter((record) => record.status === "FINALIZED" || record.status === "PAID").sort((a, b) => String(b.period).localeCompare(String(a.period)))[0];
  return item ? { period: String(item.period ?? ""), net: Number(item.net ?? 0), status: String(item.status ?? "") } : null;
}

const REPORTS = ["daily", "monthly", "employee", "department", "late", "early", "absentee", "half", "overtime", "incomplete", "corrections", "leave", "unpaidleave", "upcoming", "balance", "master", "joining", "exit", "status", "designation", "shift", "shiftmaster", "weeklyoff", "shiftchange", "holiday", "payroll", "payrollpay", "revisions", "audit"] as const;
export type ReportType = (typeof REPORTS)[number];

export async function buildReport(actor: SessionUser, url: URL): Promise<ReportTable> {
  if (!url?.searchParams) throw new ApiError(400, "Choose a valid report.");
  const type = url.searchParams.get("type") || "daily";
  if (!REPORTS.includes(type as ReportType)) throw new ApiError(400, "Unknown report.");
  const settings = await getSettings();
  const today = companyToday(settings.timezone);
  const from = url.searchParams.get("from") || today;
  const to = url.searchParams.get("to") || from;
  if (!isCalendarDate(from) || !isCalendarDate(to) || from > to) {
    throw new ApiError(400, "Choose a valid date range.");
  }
  if (eachDate(from, to).length > 370) throw new ApiError(400, "Reports are limited to one year.");
  const report = type as ReportType;
  if (report === "absentee" && eachDate(from, to).length > 31) {
    throw new ApiError(400, "Absentee reports are limited to 31 days.");
  }
  const departmentId = url.searchParams.get("departmentId") || "";
  const designationId = url.searchParams.get("designationId") || "";
  const shiftId = url.searchParams.get("shiftId") || "";
  const statusFilter = url.searchParams.get("status") || "";
  const employeeId = url.searchParams.get("employeeId") || "";
  const query = (url.searchParams.get("q") || "").trim().toLowerCase();
  if (report === "employee" && !employeeId) throw new ApiError(400, "Choose an employee for this report.");

  if (report === "master" || report === "joining" || report === "exit" || report === "status" || report === "designation" || report === "shift" || report === "weeklyoff" || report === "shiftchange") {
    return directoryReport(report, from, to, { departmentId, designationId, shiftId, employeeId, statusFilter, query });
  }
  if (report === "shiftmaster") return shiftMasterReport();
  if (report === "holiday") return holidayReport(from, to, departmentId);
  if (report === "audit") return auditReport(actor, url);
  if (report === "balance") return balanceReport(departmentId, employeeId, query);
  if (report === "payroll" || report === "payrollpay" || report === "revisions") {
    return storedPayrollReport(report, from, to, departmentId, employeeId, statusFilter, query);
  }
  if (report === "leave" || report === "unpaidleave" || report === "upcoming") {
    const start = report === "upcoming" && from < today ? today : from;
    return leaveReport(start, to, departmentId, employeeId, report === "upcoming" ? "approved" : statusFilter, report === "unpaidleave", query, report === "upcoming" ? "Upcoming approved leave" : "");
  }
  if (report === "corrections") return correctionReport(from, to, departmentId, designationId, employeeId, query, settings.timezone);

  const workspace = await loadWorkspace(from, to);
  const days = eachDate(from, to);
  const withPunches = workspace.employees.filter((employee) => employee.status === "terminated" && days.some((date) => workspace.attendance.has(`${employee.id}_${date}`)));
  let employees = [...peopleFor(workspace), ...withPunches];
  if (departmentId) employees = employees.filter((employee) => employee.departmentId === departmentId);
  if (designationId) employees = employees.filter((employee) => employee.designationId === designationId);
  if (shiftId && report !== "daily") employees = employees.filter((employee) => employee.shiftId === shiftId);
  if (query) employees = employees.filter((employee) => `${employee.fullName} ${employee.employeeCode}`.toLowerCase().includes(query));
  if (employeeId) employees = employees.filter((employee) => employee.id === employeeId);
  const departmentName = (id: string) => workspace.departments.get(id) ?? "—";

  if (report === "monthly") {
    const rows = employees.map((employee) => {
      const bucket = { present: 0, late: 0, half: 0, absent: 0, leave: 0, work: 0, overtime: 0 };
      for (const date of eachDate(from, to)) {
        const kind = classify(employee, date, workspace);
        if (kind === "present" || kind === "incomplete") bucket.present += 1;
        else if (kind === "late") bucket.late += 1;
        else if (kind === "half_day") bucket.half += 1;
        else if (kind === "absent") bucket.absent += 1;
        else if (kind === "on_leave") bucket.leave += 1;
        const record = workspace.attendance.get(`${employee.id}_${date}`);
        bucket.work += record?.workMinutes ?? 0;
        bucket.overtime += record?.overtimeMinutes ?? 0;
      }
      return [employee.fullName, employee.employeeCode, departmentName(employee.departmentId), bucket.present, bucket.late, bucket.half, bucket.absent, bucket.leave, formatMinutes(bucket.work), formatMinutes(bucket.overtime)];
    });
    return table(`Monthly attendance ${formatCompanyDate(from)} to ${formatCompanyDate(to)}`, `monthly-attendance-${from}-${to}`, ["Employee", "ID", "Department", "Present", "Late", "Half day", "Absent", "Leave", "Work", "Overtime"], rows);
  }

  if (report === "department") {
    const names = new Map<string, { employees: number; present: number; late: number; half: number; absent: number; leave: number }>();
    employees.forEach((employee) => {
      const name = departmentName(employee.departmentId);
      const row = names.get(name) ?? { employees: 0, present: 0, late: 0, half: 0, absent: 0, leave: 0 };
      row.employees += 1;
      for (const date of eachDate(from, to)) {
        const kind = classify(employee, date, workspace);
        if (kind === "present" || kind === "incomplete") row.present += 1;
        else if (kind === "late") row.late += 1;
        else if (kind === "half_day") row.half += 1;
        else if (kind === "absent") row.absent += 1;
        else if (kind === "on_leave") row.leave += 1;
      }
      names.set(name, row);
    });
    const rows = [...names.entries()].map(([name, row]) => {
      const scheduled = row.present + row.late + row.half + row.absent;
      const percent = scheduled ? `${Math.round(((row.present + row.late + row.half) / scheduled) * 100)}%` : "—";
      return [name, row.employees, row.present, row.late, row.half, row.absent, row.leave, percent];
    });
    return table(`Department attendance ${formatCompanyDate(from)} to ${formatCompanyDate(to)}`, `department-${from}-${to}`, ["Department", "Employees", "Present", "Late", "Half day", "Absent", "On leave", "Attendance"], rows);
  }

  const rows: (string | number)[][] = [];
  for (const date of eachDate(from, to)) {
    for (const employee of employees) {
      const kind = classify(employee, date, workspace);
      const record = workspace.attendance.get(`${employee.id}_${date}`);
      if (report === "daily" && shiftId && (shiftFor(employee, date, workspace)?.id ?? employee.shiftId) !== shiftId) continue;
      if (report === "absentee" && kind !== "absent") continue;
      if (report === "late" && kind !== "late") continue;
      if (report === "early" && !(record && record.earlyMinutes > 0)) continue;
      if (report === "half" && kind !== "half_day") continue;
      if (report === "overtime" && !(record && record.overtimeMinutes > 0)) continue;
      if (report === "incomplete" && kind !== "incomplete") continue;
      if ((report === "daily" || report === "employee") && !kind) continue;
      if (statusFilter && kind !== statusFilter) continue;
      rows.push([
        employee.fullName,
        employee.employeeCode,
        departmentName(employee.departmentId),
        formatCompanyDate(date),
        kind ? kind.replace("_", " ") : "—",
        formatCompanyTime(record?.checkInAt, settings.timezone),
        formatCompanyTime(record?.checkOutAt, settings.timezone),
        record?.lateMinutes ?? 0,
        record?.earlyMinutes ?? 0,
        formatMinutes(record?.workMinutes),
        formatMinutes(record?.overtimeMinutes ?? 0),
        record?.source ?? "—",
      ]);
    }
  }
  const titles: Record<string, string> = {
    daily: "Daily attendance",
    employee: "Employee attendance",
    late: "Late arrivals",
    early: "Early leaving",
    absentee: "Absentees",
    half: "Half day",
    overtime: "Overtime (calculated, not pay-approved)",
    incomplete: "Incomplete attendance",
  };
  return table(`${titles[report] ?? "Attendance"} ${formatCompanyDate(from)} to ${formatCompanyDate(to)}`, `${report}-${from}-${to}`, ["Employee", "ID", "Department", "Date", "Status", "Check in", "Check out", "Late min", "Early min", "Work", "Overtime", "Source"], rows);
}

function weekdayList(days: number[]) {
  return days.map((day) => WEEKDAY_NAMES[day] ?? String(day)).join(", ") || "—";
}

function monthsInRange(from: string, to: string) {
  const months: string[] = [];
  let cursor = from.slice(0, 7);
  const end = to.slice(0, 7);
  while (cursor <= end && months.length < 14) {
    months.push(cursor);
    const next = shiftMonths(`${cursor}-01`, 1).slice(0, 7);
    if (next <= cursor) break;
    cursor = next;
  }
  return months;
}

async function directoryReport(report: ReportType, from: string, to: string, filters: { departmentId: string; designationId: string; shiftId: string; employeeId: string; statusFilter: string; query: string }): Promise<ReportTable> {
  const [employeesSnap, departmentSnap, designationSnap, shiftSnap, assignmentSnap] = await Promise.all([
    adminDb().collection("employees").orderBy("nameLower").limit(1000).get(),
    adminDb().collection("departments").get(),
    adminDb().collection("designations").get(),
    adminDb().collection("shifts").get(),
    report === "shiftchange" ? adminDb().collection("shiftAssignments").get() : Promise.resolve(null),
  ]);
  const departments = new Map(departmentSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "—")]));
  const designations = new Map(designationSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "—")]));
  const shifts = new Map(shiftSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "—")]));
  const capped = employeesSnap.size === 1000;
  if (report === "shiftchange" && assignmentSnap) {
    const people = new Map(employeesSnap.docs.map((doc) => [doc.id, mapEmployee(doc.id, doc.data())]));
    const rows = assignmentSnap.docs.flatMap((doc) => {
      const data = doc.data();
      const effective = String(data.effectiveDate ?? "");
      if (effective < from || effective > to) return [];
      const employee = people.get(String(data.employeeId ?? ""));
      if (!employee) return [];
      if (filters.departmentId && employee.departmentId !== filters.departmentId) return [];
      if (filters.designationId && employee.designationId !== filters.designationId) return [];
      if (filters.shiftId && String(data.shiftId ?? "") !== filters.shiftId) return [];
      if (filters.employeeId && employee.id !== filters.employeeId) return [];
      if (filters.query && !`${employee.fullName} ${employee.employeeCode}`.toLowerCase().includes(filters.query)) return [];
      return [[employee.fullName, employee.employeeCode, departments.get(employee.departmentId) ?? "—", designations.get(employee.designationId) ?? "—", shifts.get(String(data.shiftId ?? "")) ?? "—", formatCompanyDate(effective)]];
    });
    return table(`Shift changes ${formatCompanyDate(from)} to ${formatCompanyDate(to)}`, `shift-changes-${from}-${to}`, ["Employee", "ID", "Department", "Designation", "Shift", "Effective"], rows, capped);
  }
  let people = employeesSnap.docs.map((doc) => mapEmployee(doc.id, doc.data()));
  if (filters.departmentId) people = people.filter((employee) => employee.departmentId === filters.departmentId);
  if (filters.designationId) people = people.filter((employee) => employee.designationId === filters.designationId);
  if (filters.shiftId && (report === "shift" || report === "weeklyoff")) people = people.filter((employee) => employee.shiftId === filters.shiftId);
  if (filters.employeeId) people = people.filter((employee) => employee.id === filters.employeeId);
  if (filters.query) people = people.filter((employee) => `${employee.fullName} ${employee.employeeCode}`.toLowerCase().includes(filters.query));
  if (filters.statusFilter && (report === "master" || report === "status" || report === "designation")) people = people.filter((employee) => employee.status === filters.statusFilter);
  if (report === "joining") people = people.filter((employee) => employee.joiningDate >= from && employee.joiningDate <= to);
  if (report === "exit") people = people.filter((employee) => employee.status === "terminated");
  if (report === "designation") {
    const groups = new Map<string, { name: string; department: string; employees: number; active: number; inactive: number; terminated: number }>();
    people.forEach((employee) => {
      const key = `${employee.designationId}:${employee.departmentId}`;
      const row = groups.get(key) ?? { name: designations.get(employee.designationId) ?? "—", department: departments.get(employee.departmentId) ?? "—", employees: 0, active: 0, inactive: 0, terminated: 0 };
      row.employees += 1;
      if (employee.status === "active") row.active += 1;
      else if (employee.status === "terminated") row.terminated += 1;
      else row.inactive += 1;
      groups.set(key, row);
    });
    const rows = [...groups.values()].map((row) => [row.name, row.department, row.employees, row.active, row.inactive, row.terminated]);
    return table("Employees by designation (current records)", `designation-${from}`, ["Designation", "Department", "Employees", "Active", "Inactive", "Terminated"], rows, capped);
  }
  const rows = people.map((employee) => [
    employee.fullName,
    employee.employeeCode,
    departments.get(employee.departmentId) ?? "—",
    designations.get(employee.designationId) ?? "—",
    employee.employmentType.replaceAll("_", " "),
    employee.status,
    employee.joiningDate ? formatCompanyDate(employee.joiningDate) : "—",
    shifts.get(employee.shiftId) ?? "—",
    weekdayList(employee.weeklyOff),
  ]);
  const titles: Record<string, string> = {
    master: "Employee master (current records)",
    joining: `New joiners ${formatCompanyDate(from)} to ${formatCompanyDate(to)}`,
    exit: "Terminated employees (current status; no exit date is stored)",
    status: "Employee status (current records)",
    shift: "Shift allocation (current records)",
    weeklyoff: "Weekly offs (current records)",
  };
  return table(titles[report] ?? "Employees", `${report}-${from}-${to}`, ["Employee", "ID", "Department", "Designation", "Employment", "Status", "Joined", "Shift", "Weekly off"], rows, capped);
}

async function shiftMasterReport(): Promise<ReportTable> {
  const snap = await adminDb().collection("shifts").get();
  const rows = snap.docs.map((doc) => {
    const shift = mapShift(doc.id, doc.data());
    return [shift.name, shift.code, shift.startTime, shift.endTime, shift.graceMinutes, shift.breakMinutes, weekdayList(shift.weeklyOff), shift.active ? "Active" : "Inactive"];
  }).sort((left, right) => String(left[0]).localeCompare(String(right[0])));
  return table("Shift master (current records)", "shift-master", ["Shift", "Code", "Start", "End", "Grace min", "Break min", "Weekly off", "Status"], rows);
}

async function holidayReport(from: string, to: string, departmentId: string): Promise<ReportTable> {
  const [holidaySnap, departmentSnap] = await Promise.all([
    adminDb().collection("holidays").get(),
    adminDb().collection("departments").get(),
  ]);
  const departments = new Map(departmentSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "—")]));
  const years = new Set<string>();
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year += 1) years.add(String(year));
  const rows = holidaySnap.docs.flatMap((doc) => {
    const holiday = mapHoliday(doc.id, doc.data());
    if (departmentId && holiday.scope === "department" && holiday.departmentId !== departmentId) return [];
    const dates = holiday.recurring
      ? [...years].map((year) => holidayOccurrence(holiday, year)).filter((date) => date >= from && date <= to)
      : holiday.date >= from && holiday.date <= to ? [holiday.date] : [];
    return dates.map((date) => [formatCompanyDate(date), holiday.name, holiday.scope === "department" ? "Department" : "Company", holiday.scope === "department" ? departments.get(holiday.departmentId) ?? "—" : "All", holiday.recurring ? "Every year" : "Once"]);
  }).sort((left, right) => String(left[0]).localeCompare(String(right[0])));
  return table(`Holiday calendar ${formatCompanyDate(from)} to ${formatCompanyDate(to)}`, `holidays-${from}-${to}`, ["Date", "Holiday", "Scope", "Department", "Repeat"], rows);
}

async function auditReport(actor: SessionUser, url: URL): Promise<ReportTable> {
  const settings = await getSettings();
  const listed = await listAudit(actor, url, { pageSize: 1000, scanCap: 2000 });
  const rows = listed.items.map((item) => [
    formatCompanyDateTime(item.createdAt, settings.timezone),
    item.actorName,
    item.actorRole,
    item.result,
    item.action,
    item.summary,
  ]);
  const from = url.searchParams.get("from") || "";
  const to = url.searchParams.get("to") || from;
  return table(`Activity ${from && to ? `${formatCompanyDate(from)} to ${formatCompanyDate(to)}` : ""}`.trim(), `activity-${from}-${to}`, ["When", "Actor", "Role", "Result", "Action", "Summary"], rows, Boolean(listed.nextCursor));
}

async function balanceReport(departmentId: string, employeeId: string, query: string): Promise<ReportTable> {
  const settings = await getSettings();
  const year = leaveYear(settings.timezone, settings.leaveYearStart);
  const [balanceSnap, peopleSnap, departmentSnap] = await Promise.all([
    adminDb().collection("leaveBalances").get(),
    adminDb().collection("employees").orderBy("nameLower").limit(1000).get(),
    adminDb().collection("departments").get(),
  ]);
  const departments = new Map(departmentSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "—")]));
  const people = new Map(peopleSnap.docs.map((doc) => [doc.id, mapEmployee(doc.id, doc.data())]));
  const remaining = (bucket: { allocated: number; used: number }) => Math.max(0, bucket.allocated - bucket.used);
  const rows = balanceSnap.docs.flatMap((doc) => {
    const employee = people.get(doc.id);
    if (!employee) return [];
    if (departmentId && employee.departmentId !== departmentId) return [];
    if (employeeId && employee.id !== employeeId) return [];
    if (query && !`${employee.fullName} ${employee.employeeCode}`.toLowerCase().includes(query)) return [];
    const balance = mapBalance(doc.id, doc.data(), year);
    return [[
      employee.fullName,
      employee.employeeCode,
      departments.get(employee.departmentId) ?? "—",
      balance.year,
      balance.casual.allocated,
      balance.casual.used,
      remaining(balance.casual),
      balance.sick.allocated,
      balance.sick.used,
      remaining(balance.sick),
      balance.earned.allocated,
      balance.earned.used,
      remaining(balance.earned),
      balance.unpaid.used,
    ]];
  });
  return table(`Leave balances for ${year} (stored allocation and use)`, `leave-balances-${year}`, ["Employee", "ID", "Department", "Year", "Casual allocated", "Casual used", "Casual remaining", "Sick allocated", "Sick used", "Sick remaining", "Earned allocated", "Earned used", "Earned remaining", "Unpaid used"], rows, peopleSnap.size === 1000);
}

async function correctionReport(from: string, to: string, departmentId: string, designationId: string, employeeId: string, query: string, zone: string): Promise<ReportTable> {
  const [snap, peopleSnap, departmentSnap] = await Promise.all([
    adminDb().collection("attendanceCorrections").where("date", ">=", from).where("date", "<=", to).orderBy("date", "desc").limit(2000).get(),
    adminDb().collection("employees").orderBy("nameLower").limit(1000).get(),
    adminDb().collection("departments").get(),
  ]);
  const departments = new Map(departmentSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "—")]));
  const people = new Map(peopleSnap.docs.map((doc) => [doc.id, mapEmployee(doc.id, doc.data())]));
  const rows = snap.docs.flatMap((doc) => {
    const item = doc.data();
    const employee = people.get(String(item.employeeId ?? ""));
    if (!employee) return [];
    if (departmentId && employee.departmentId !== departmentId) return [];
    if (designationId && employee.designationId !== designationId) return [];
    if (employeeId && employee.id !== employeeId) return [];
    if (query && !`${employee.fullName} ${employee.employeeCode}`.toLowerCase().includes(query)) return [];
    const before = item.before && typeof item.before === "object" ? item.before as Record<string, unknown> : {};
    const after = item.after && typeof item.after === "object" ? item.after as Record<string, unknown> : {};
    const punch = (value: unknown) => {
      const text = iso(value);
      return text ? formatCompanyTime(text, zone) : "—";
    };
    return [[
      formatCompanyDate(String(item.date ?? "")),
      employee.fullName,
      employee.employeeCode,
      departments.get(employee.departmentId) ?? "—",
      String(before.status ?? "—"),
      String(after.status ?? "—"),
      punch(before.checkInAt),
      punch(after.checkInAt),
      punch(before.checkOutAt),
      punch(after.checkOutAt),
      String(item.reason ?? ""),
      String(item.actorName ?? ""),
    ]];
  });
  return table(`Attendance corrections ${formatCompanyDate(from)} to ${formatCompanyDate(to)}`, `corrections-${from}-${to}`, ["Date", "Employee", "ID", "Department", "Status before", "Status after", "In before", "In after", "Out before", "Out after", "Reason", "Changed by"], rows, snap.size === 2000);
}

async function storedPayrollReport(report: ReportType, from: string, to: string, departmentId: string, employeeId: string, statusFilter: string, query: string): Promise<ReportTable> {
  const months = monthsInRange(from, to);
  if (report === "revisions") {
    const [profiles, peopleSnap, departmentSnap] = await Promise.all([
      adminDb().collection("employeeSalaryProfiles").get(),
      adminDb().collection("employees").get(),
      adminDb().collection("departments").get(),
    ]);
    const people = new Map(peopleSnap.docs.map((doc) => [doc.id, doc.data()]));
    const departments = new Map(departmentSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "—")]));
    const rows = profiles.docs.flatMap((doc) => {
      const employee = people.get(doc.id);
      if (!employee || (departmentId && employee.departmentId !== departmentId) || (employeeId && doc.id !== employeeId)) return [];
      if (query && !`${String(employee.fullName ?? "")} ${String(employee.employeeCode ?? "")}`.toLowerCase().includes(query)) return [];
      const revisions = Array.isArray(doc.data().revisions) ? doc.data().revisions as { effectiveFrom?: string; gross?: number; net?: number; reason?: string }[] : [];
      return revisions.filter((item) => item.effectiveFrom && item.effectiveFrom >= from && item.effectiveFrom <= to).map((item) => [
        String(employee.fullName ?? ""),
        String(employee.employeeCode ?? ""),
        departments.get(String(employee.departmentId ?? "")) ?? "—",
        item.effectiveFrom ?? "",
        item.gross ?? 0,
        item.net ?? 0,
        item.reason ?? "",
      ]);
    });
    return table(`Salary revisions ${formatCompanyDate(from)} to ${formatCompanyDate(to)}`, `revisions-${from}-${to}`, ["Employee", "ID", "Department", "Effective", "Gross", "Net", "Reason"], rows);
  }
  const snaps = await Promise.all(months.map((period) => adminDb().collection("payrollRecords").where("period", "==", period).limit(500).get()));
  const truncated = snaps.some((snap) => snap.size === 500);
  const rows = snaps.flatMap((snap, index) => snap.docs.flatMap((doc) => {
    const item = doc.data();
    if (departmentId && item.departmentId !== departmentId) return [];
    if (employeeId && item.employeeId !== employeeId) return [];
    if (statusFilter && item.status !== statusFilter) return [];
    if (query && !`${String(item.employeeName ?? "")} ${String(item.employeeCode ?? "")}`.toLowerCase().includes(query)) return [];
    const paid = item.status === "PAID";
    const payment = item.payment && typeof item.payment === "object" ? item.payment as { date?: string; reference?: string; method?: string } : {};
    if (report === "payrollpay") return [[months[index], item.employeeName, item.employeeCode, item.departmentName, item.net, item.status, paid ? payment.date ?? "" : "", paid ? payment.reference ?? "" : "", paid ? payment.method ?? "" : ""]];
    return [[months[index], item.employeeName, item.employeeCode, item.departmentName, item.gross, item.totalDeductions, item.net, item.paidDays ?? "", item.status]];
  }));
  const label = months.length === 1 ? months[0] : `${months[0]} to ${months[months.length - 1]}`;
  return table(report === "payrollpay" ? `Payroll payments ${label}` : `Payroll register ${label}`, `payroll-${months[0]}-${months[months.length - 1]}`, report === "payrollpay"
    ? ["Month", "Employee", "ID", "Department", "Net", "Status", "Payment date", "Reference", "Method"]
    : ["Month", "Employee", "ID", "Department", "Gross", "Deductions", "Net", "Paid days", "Status"], rows, truncated);
}

async function leaveReport(from: string, to: string, departmentId: string, employeeId: string, statusFilter = "", unpaidOnly = false, query = "", title = ""): Promise<ReportTable> {
  if (from > to) return table(title || "Leave report", `leave-${from}-${to}`, ["Employee", "ID", "Department", "Type", "From", "To", "Days", "Status", "Reason"], []);
  const [snap, departmentSnap] = await Promise.all([
    adminDb().collection("leaveApplications").get(),
    adminDb().collection("departments").get(),
  ]);
  const departments = new Map(departmentSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "—")]));
  const rows = snap.docs
    .map((doc) => mapLeave(doc.id, doc.data()))
    .filter((leave) => leave.startDate <= to && leave.endDate >= from)
    .filter((leave) => !departmentId || leave.departmentId === departmentId)
    .filter((leave) => !employeeId || leave.employeeId === employeeId)
    .filter((leave) => !statusFilter || leave.status === statusFilter)
    .filter((leave) => !unpaidOnly || leave.type === "unpaid")
    .filter((leave) => !query || `${leave.employeeName} ${leave.employeeCode}`.toLowerCase().includes(query))
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || a.employeeName.localeCompare(b.employeeName))
    .map((leave) => [leave.employeeName, leave.employeeCode, departments.get(leave.departmentId) ?? "—", leave.type.replaceAll("_", " "), formatCompanyDate(leave.startDate), formatCompanyDate(leave.endDate), leave.days, leave.status, leave.reason]);
  const heading = title || (unpaidOnly ? "Unpaid leave" : "Leave applications");
  return table(`${heading} ${formatCompanyDate(from)} to ${formatCompanyDate(to)}`, `leave-${from}-${to}`, ["Employee", "ID", "Department", "Type", "From", "To", "Days", "Status", "Reason"], rows);
}

function table(title: string, filename: string, columns: string[], rows: (string | number)[][], truncated = false): ReportTable {
  return { title, filename, columns, rows: rows.slice(0, 5000), truncated: truncated || rows.length > 5000 };
}
