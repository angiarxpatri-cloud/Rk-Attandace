import "server-only";
import { adminDb } from "@/lib/firebase/admin";
import { formatMinutes } from "@/lib/utils";
import { addDays, companyToday, eachDate, formatCompanyDate, formatCompanyTime, formatMonthLabel, monthStart, shiftMonths, upcomingAnniversary, weekdayFromDateString } from "@/lib/time";
import type { AttendanceRecord, CompanySettings, Employee, LeaveApplication, ReportTable, SessionUser, Shift } from "@/types";
import { ApiError } from "@/lib/server/http";
import { mapAttendance, mapDepartment, mapEmployee, mapLeave, mapShift } from "@/lib/server/mappers";
import { getEmployeeBundle, listAnnouncements } from "@/lib/server/people";
import { getSettings } from "@/lib/server/settings";

type DayKind = "present" | "late" | "half_day" | "absent" | "on_leave" | "weekly_off";

type Workspace = {
  settings: CompanySettings;
  employees: Employee[];
  attendance: Map<string, AttendanceRecord>;
  leaves: Map<string, LeaveApplication[]>;
  shifts: Map<string, Shift>;
  departments: Map<string, string>;
};

function monthEnd(date: string) {
  return addDays(shiftMonths(monthStart(date), 1), -1);
}

async function loadWorkspace(from: string, to: string): Promise<Workspace> {
  const settings = await getSettings();
  const [employeesSnap, attendanceSnap, leaveSnap, departmentSnap, shiftSnap] = await Promise.all([
    adminDb().collection("employees").get(),
    adminDb().collection("attendance").where("date", ">=", from).where("date", "<=", to).get(),
    adminDb().collection("leaveApplications").where("status", "==", "approved").get(),
    adminDb().collection("departments").get(),
    adminDb().collection("shifts").get(),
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
  };
}

function classify(employee: Employee, date: string, workspace: Workspace): DayKind | null {
  if (employee.status === "terminated") return null;
  if (employee.joiningDate && date < employee.joiningDate) return null;
  const record = workspace.attendance.get(`${employee.id}_${date}`);
  if (record) {
    if (record.status === "late" || record.status === "half_day") return record.status;
    return "present";
  }
  const weekday = weekdayFromDateString(date);
  if (!workspace.settings.workingDays.includes(weekday)) return "weekly_off";
  const shift = workspace.shifts.get(employee.shiftId);
  const offs = employee.weeklyOff.length ? employee.weeklyOff : shift?.weeklyOff ?? [];
  if (offs.includes(weekday)) return "weekly_off";
  const covered = (workspace.leaves.get(employee.id) ?? []).some((leave) => leave.startDate <= date && date <= leave.endDate);
  if (covered) return "on_leave";
  if (employee.status !== "active") return null;
  return "absent";
}

function peopleFor(workspace: Workspace) {
  return workspace.employees.filter((employee) => employee.status !== "terminated");
}

export async function dashboardSummary(dateInput?: string | null) {
  const settings = await getSettings();
  const date = dateInput && /^\d{4}-\d{2}-\d{2}$/.test(dateInput) ? dateInput : companyToday(settings.timezone);
  const from = monthStart(shiftMonths(date, -5));
  const workspace = await loadWorkspace(from, date);
  const active = workspace.employees.filter((employee) => employee.status === "active");
  const counts = { present: 0, late: 0, half_day: 0, absent: 0, on_leave: 0 };
  active.forEach((employee) => {
    const kind = classify(employee, date, workspace);
    if (kind && kind !== "weekly_off" && kind in counts) counts[kind as keyof typeof counts] += 1;
  });
  const scheduled = counts.present + counts.late + counts.half_day + counts.absent;
  const attended = counts.present + counts.late + counts.half_day;

  const weekly = eachDate(addDays(date, -6), date).map((day) => {
    const bucket = { present: 0, late: 0, absent: 0 };
    active.forEach((employee) => {
      const kind = classify(employee, day, workspace);
      if (kind === "present" || kind === "half_day") bucket.present += 1;
      else if (kind === "late") bucket.late += 1;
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
        if (kind === "present") bucket.present += 1;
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

  const [recentEmployeesSnap, recentAttendanceSnap] = await Promise.all([
    adminDb().collection("employees").orderBy("createdAt", "desc").limit(5).get(),
    adminDb().collection("attendance").orderBy("createdAt", "desc").limit(8).get(),
  ]);

  return {
    timezone: settings.timezone,
    companyName: settings.companyName,
    date,
    stats: {
      totalEmployees: active.length,
      presentToday: attended,
      absentToday: counts.absent,
      onLeave: counts.on_leave,
      lateArrivals: counts.late,
      attendancePercentage: scheduled ? Math.round((attended / scheduled) * 1000) / 10 : 100,
    },
    weekly,
    monthly,
    departments: [...departmentCounts.entries()].map(([name, count]) => ({ name, count })),
    recentAttendance: recentAttendanceSnap.docs.map((doc) => mapAttendance(doc.id, doc.data())),
    recentEmployees: recentEmployeesSnap.docs.map((doc) => {
      const employee = mapEmployee(doc.id, doc.data());
      return { ...employee, departmentName: workspace.departments.get(employee.departmentId) ?? "—" };
    }),
    currentlyPresent: todayRecords.filter((record) => record.openSession).map((record) => ({
      ...record,
      photoURL: byId.get(record.employeeId)?.photoURL ?? "",
      departmentName: workspace.departments.get(record.departmentId) ?? "—",
    })),
    celebrations,
  };
}

export async function portalHome(actor: SessionUser) {
  if (!actor.employeeId) throw new ApiError(404, "No employee profile is linked to this login.");
  const bundle = await getEmployeeBundle(actor, actor.employeeId);
  const today = companyToday(bundle.timezone);
  const start = monthStart(today);
  const end = monthEnd(today);
  const settings = await getSettings();
  const attendance = new Map(bundle.attendance.map((record) => [`${record.employeeId}_${record.date}`, record]));
  const leaves = new Map<string, LeaveApplication[]>();
  leaves.set(actor.employeeId, bundle.leaves.filter((leave) => leave.status === "approved"));
  const workspace: Workspace = {
    settings,
    employees: [bundle.employee],
    attendance,
    leaves,
    shifts: new Map(bundle.shift ? [[bundle.shift.id, bundle.shift]] : []),
    departments: new Map([[bundle.employee.departmentId, bundle.employee.departmentName ?? "—"]]),
  };
  const calendar = eachDate(start, end).map((date) => ({
    date,
    status: date > today ? "upcoming" : classify(bundle.employee, date, workspace) ?? "empty",
  }));
  const monthDays = calendar.filter((day) => day.date <= today);
  const count = (status: string) => monthDays.filter((day) => day.status === status).length;
  const todayRecord = bundle.attendance.find((record) => record.date === today) ?? null;
  const announcements = (await listAnnouncements(true))
    .filter((item) => item.audience === "all" || item.departmentId === bundle.employee.departmentId)
    .slice(0, 4);
  return {
    timezone: bundle.timezone,
    employee: bundle.employee,
    shift: bundle.shift,
    balances: bundle.balances,
    today: todayRecord,
    month: {
      present: count("present"),
      late: count("late"),
      halfDay: count("half_day"),
      absent: count("absent"),
      leave: count("on_leave"),
      workMinutes: bundle.attendance.filter((record) => record.date >= start && record.date <= today).reduce((sum, record) => sum + (record.workMinutes ?? 0), 0),
      overtimeMinutes: bundle.attendance.filter((record) => record.date >= start && record.date <= today).reduce((sum, record) => sum + record.overtimeMinutes, 0),
    },
    calendar,
    announcements,
  };
}

const REPORTS = ["daily", "monthly", "employee", "late", "absentee", "overtime", "department", "leave"] as const;
export type ReportType = (typeof REPORTS)[number];

export async function buildReport(url: URL): Promise<ReportTable> {
  const type = url.searchParams.get("type") || "daily";
  if (!REPORTS.includes(type as ReportType)) throw new ApiError(400, "Unknown report.");
  const settings = await getSettings();
  const today = companyToday(settings.timezone);
  const from = url.searchParams.get("from") || today;
  const to = url.searchParams.get("to") || from;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    throw new ApiError(400, "Choose a valid date range.");
  }
  if (eachDate(from, to).length > 370) throw new ApiError(400, "Reports are limited to one year.");
  const report = type as ReportType;
  if (report === "absentee" && eachDate(from, to).length > 31) {
    throw new ApiError(400, "Absentee reports are limited to 31 days.");
  }
  const departmentId = url.searchParams.get("departmentId") || "";
  const employeeId = url.searchParams.get("employeeId") || "";
  if (report === "employee" && !employeeId) throw new ApiError(400, "Choose an employee for this report.");

  if (report === "leave") return leaveReport(from, to, departmentId, employeeId);

  const workspace = await loadWorkspace(from, to);
  let employees = peopleFor(workspace);
  if (departmentId) employees = employees.filter((employee) => employee.departmentId === departmentId);
  if (employeeId) employees = employees.filter((employee) => employee.id === employeeId);
  const departmentName = (id: string) => workspace.departments.get(id) ?? "—";

  if (report === "monthly") {
    const rows = employees.map((employee) => {
      const bucket = { present: 0, late: 0, half: 0, absent: 0, leave: 0, work: 0, overtime: 0 };
      for (const date of eachDate(from, to)) {
        const kind = classify(employee, date, workspace);
        if (kind === "present") bucket.present += 1;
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
    return table("Monthly attendance", `monthly-attendance-${from}-${to}`, ["Employee", "ID", "Department", "Present", "Late", "Half day", "Absent", "Leave", "Work", "Overtime"], rows);
  }

  if (report === "department") {
    const names = new Map<string, { employees: number; present: number; late: number; half: number; absent: number; leave: number }>();
    employees.forEach((employee) => {
      const name = departmentName(employee.departmentId);
      const row = names.get(name) ?? { employees: 0, present: 0, late: 0, half: 0, absent: 0, leave: 0 };
      row.employees += 1;
      const kind = classify(employee, from, workspace);
      if (kind === "present") row.present += 1;
      else if (kind === "late") row.late += 1;
      else if (kind === "half_day") row.half += 1;
      else if (kind === "absent") row.absent += 1;
      else if (kind === "on_leave") row.leave += 1;
      names.set(name, row);
    });
    const rows = [...names.entries()].map(([name, row]) => {
      const scheduled = row.present + row.late + row.half + row.absent;
      const percent = scheduled ? `${Math.round(((row.present + row.late + row.half) / scheduled) * 100)}%` : "—";
      return [name, row.employees, row.present, row.late, row.half, row.absent, row.leave, percent];
    });
    return table(`Department attendance on ${formatCompanyDate(from)}`, `department-${from}`, ["Department", "Employees", "Present", "Late", "Half day", "Absent", "On leave", "Attendance"], rows);
  }

  const rows: (string | number)[][] = [];
  for (const date of eachDate(from, to)) {
    for (const employee of employees) {
      const kind = classify(employee, date, workspace);
      const record = workspace.attendance.get(`${employee.id}_${date}`);
      if (report === "absentee" && kind !== "absent") continue;
      if (report === "late" && !(record && record.lateMinutes > 0)) continue;
      if (report === "overtime" && !(record && record.overtimeMinutes > 0)) continue;
      if ((report === "daily" || report === "employee") && !kind) continue;
      rows.push([
        employee.fullName,
        employee.employeeCode,
        departmentName(employee.departmentId),
        formatCompanyDate(date),
        kind ? kind.replace("_", " ") : "—",
        formatCompanyTime(record?.checkInAt, settings.timezone),
        formatCompanyTime(record?.checkOutAt, settings.timezone),
        record?.lateMinutes ?? 0,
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
    absentee: "Absentees",
    overtime: "Overtime",
  };
  return table(titles[report] ?? "Attendance", `${report}-${from}-${to}`, ["Employee", "ID", "Department", "Date", "Status", "Check in", "Check out", "Late min", "Work", "Overtime", "Source"], rows);
}

async function leaveReport(from: string, to: string, departmentId: string, employeeId: string): Promise<ReportTable> {
  const snap = await adminDb().collection("leaveApplications").limit(500).get();
  const rows = snap.docs
    .map((doc) => mapLeave(doc.id, doc.data()))
    .filter((leave) => leave.startDate <= to && leave.endDate >= from)
    .filter((leave) => !departmentId || leave.departmentId === departmentId)
    .filter((leave) => !employeeId || leave.employeeId === employeeId)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .map((leave) => [leave.employeeName, leave.employeeCode, leave.type.replace("_", " "), formatCompanyDate(leave.startDate), formatCompanyDate(leave.endDate), leave.days, leave.status, leave.reason]);
  return table("Leave report", `leave-${from}-${to}`, ["Employee", "ID", "Type", "From", "To", "Days", "Status", "Reason"], rows);
}

function table(title: string, filename: string, columns: string[], rows: (string | number)[][]): ReportTable {
  return { title, filename, columns, rows: rows.slice(0, 5000), truncated: rows.length > 5000 };
}
