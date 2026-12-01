import "server-only";
import { FieldPath } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { addDays, companyToday, eachDate, formatCompanyDate, formatCompanyTime, shiftMonths } from "@/lib/time";
import { classify, loadWorkspace } from "@/lib/server/insights";
import { ApiError } from "@/lib/server/http";
import { mapEmployee, mapLeave } from "@/lib/server/mappers";
import { getSettings } from "@/lib/server/settings";

function boundsFor(preset: string, today: string, from: string, to: string) {
  if (preset === "yesterday") {
    const day = addDays(today, -1);
    return { from: day, to: day };
  }
  if (preset === "7") return { from: addDays(today, -6), to: today };
  if (preset === "30") return { from: addDays(today, -29), to: today };
  if (preset === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  if (preset === "previous") {
    const start = shiftMonths(`${today.slice(0, 7)}-01`, -1);
    return { from: start, to: addDays(`${shiftMonths(start, 1).slice(0, 7)}-01`, -1) };
  }
  return { from, to };
}

export async function companyAnalytics(url: URL) {
  const settings = await getSettings();
  const today = companyToday(settings.timezone);
  const preset = url.searchParams.get("preset") || "7";
  const bounds = boundsFor(preset, today, url.searchParams.get("from") || today, url.searchParams.get("to") || today);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bounds.from) || !/^\d{4}-\d{2}-\d{2}$/.test(bounds.to) || bounds.from > bounds.to) {
    throw new ApiError(400, "Choose a valid date range.");
  }
  if (eachDate(bounds.from, bounds.to).length > 31) throw new ApiError(400, "Choose 31 days or fewer. Longer history belongs in a report export.");
  const departmentId = url.searchParams.get("departmentId") || "";
  const view = url.searchParams.get("view") || "attendance";
  if (view === "workforce") return { view, range: bounds, ...(await workforce(bounds, departmentId)) };
  if (view === "leave") return { view, range: bounds, ...(await leaveAnalytics(bounds, departmentId, url.searchParams.get("employeeId") || "", url.searchParams.get("leaveType") || "", today)) };
  if (view === "payroll") return { view, range: bounds, ...(await payrollAnalytics(bounds.from.slice(0, 7), departmentId)) };
  if (view === "insights") return { view, range: bounds, ...(await businessInsights(bounds, departmentId, today, settings.timezone)) };
  return { view: "attendance", range: bounds, ...(await attendanceAnalytics(bounds, departmentId, today, settings.timezone)) };
}

async function attendanceAnalytics(bounds: { from: string; to: string }, departmentId: string, today: string, timezone: string) {
  const workspace = await loadWorkspace(bounds.from, bounds.to);
  const active = workspace.employees.filter((employee) => employee.status === "active" && (!departmentId || employee.departmentId === departmentId));
  const daily = eachDate(bounds.from, bounds.to).map((date) => {
    const bucket = { date, label: formatCompanyDate(date).replace(/ \d{4}$/, ""), present: 0, absent: 0, leave: 0, late: 0, half: 0, early: 0, overtime: 0 };
    active.forEach((employee) => {
      const kind = classify(employee, date, workspace);
      const record = workspace.attendance.get(`${employee.id}_${date}`);
      if (kind === "present" || kind === "incomplete") bucket.present += 1;
      else if (kind === "late") bucket.late += 1;
      else if (kind === "half_day") bucket.half += 1;
      else if (kind === "absent") bucket.absent += 1;
      else if (kind === "on_leave") bucket.leave += 1;
      if (record && record.earlyMinutes > 0) bucket.early += 1;
      bucket.overtime += record?.overtimeMinutes ?? 0;
    });
    return bucket;
  });
  const departments = new Map<string, { present: number; late: number; half: number; absent: number }>();
  active.forEach((employee) => {
    const name = workspace.departments.get(employee.departmentId) ?? "Unassigned";
    const row = departments.get(name) ?? { present: 0, late: 0, half: 0, absent: 0 };
    eachDate(bounds.from, bounds.to).forEach((date) => {
      const kind = classify(employee, date, workspace);
      if (kind === "present" || kind === "incomplete") row.present += 1;
      else if (kind === "late") row.late += 1;
      else if (kind === "half_day") row.half += 1;
      else if (kind === "absent") row.absent += 1;
    });
    departments.set(name, row);
  });
  const liveDate = bounds.to <= today ? bounds.to : today;
  const live = active.flatMap((employee) => {
    const kind = classify(employee, liveDate, workspace);
    if (!kind || kind === "weekly_off" || kind === "holiday") return [];
    const record = workspace.attendance.get(`${employee.id}_${liveDate}`);
    return [{
      employeeName: employee.fullName,
      employeeCode: employee.employeeCode,
      department: workspace.departments.get(employee.departmentId) ?? "—",
      checkIn: formatCompanyTime(record?.checkInAt, timezone),
      checkOut: formatCompanyTime(record?.checkOutAt, timezone),
      status: kind,
    }];
  }).slice(0, 40);
  const totals = daily.reduce((sum, day) => ({
    present: sum.present + day.present,
    absent: sum.absent + day.absent,
    leave: sum.leave + day.leave,
    late: sum.late + day.late,
    half: sum.half + (day.half ?? 0),
    early: sum.early + day.early,
    overtime: sum.overtime + day.overtime,
  }), { present: 0, absent: 0, leave: 0, late: 0, half: 0, early: 0, overtime: 0 });
  return {
    daily,
    departments: [...departments.entries()].map(([name, row]) => ({ name, ...row })),
    distribution: [
      { name: "Present", value: totals.present },
      { name: "Late", value: totals.late },
      { name: "Half day", value: totals.half },
      { name: "Absent", value: totals.absent },
      { name: "Leave", value: totals.leave },
    ],
    totals: { ...totals, overtimeHours: Math.round((totals.overtime / 60) * 10) / 10 },
    liveDate,
    live,
  };
}

async function workforce(bounds: { from: string; to: string }, departmentId: string) {
  const [employeesSnap, departmentSnap, designationSnap] = await Promise.all([
    adminDb().collection("employees").orderBy("nameLower").limit(1000).get(),
    adminDb().collection("departments").get(),
    adminDb().collection("designations").get(),
  ]);
  const departments = new Map(departmentSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "Unassigned")]));
  const designations = new Map(designationSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "Unassigned")]));
  let people = employeesSnap.docs.map((doc) => mapEmployee(doc.id, doc.data()));
  if (departmentId) people = people.filter((employee) => employee.departmentId === departmentId);
  const countBy = (pick: (employee: ReturnType<typeof mapEmployee>) => string) => {
    const map = new Map<string, number>();
    people.filter((employee) => employee.status !== "terminated").forEach((employee) => map.set(pick(employee), (map.get(pick(employee)) ?? 0) + 1));
    return [...map.entries()].map(([name, count]) => ({ name, count }));
  };
  const months = new Map<string, number>();
  people.forEach((employee) => {
    if (employee.joiningDate < bounds.from || employee.joiningDate > bounds.to) return;
    const key = employee.joiningDate.slice(0, 7);
    months.set(key, (months.get(key) ?? 0) + 1);
  });
  return {
    total: people.length,
    active: people.filter((employee) => employee.status === "active").length,
    inactive: people.filter((employee) => employee.status === "inactive").length,
    joined: people.filter((employee) => employee.joiningDate >= bounds.from && employee.joiningDate <= bounds.to).length,
    exited: people.filter((employee) => employee.status === "terminated").length,
    capped: employeesSnap.size === 1000,
    departments: countBy((employee) => departments.get(employee.departmentId) ?? "Unassigned"),
    designations: countBy((employee) => designations.get(employee.designationId) ?? "Unassigned"),
    employment: countBy((employee) => employee.employmentType.replaceAll("_", " ")),
    trend: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, joined]) => ({ month, joined })),
    note: "Exited means the employee status is terminated. The directory does not store a separate exit date.",
  };
}

async function leaveAnalytics(bounds: { from: string; to: string }, departmentId: string, employeeId: string, leaveType: string, today: string) {
  const [snap, departmentSnap] = await Promise.all([
    adminDb().collection("leaveApplications").get(),
    adminDb().collection("departments").get(),
  ]);
  const departmentNames = new Map(departmentSnap.docs.map((doc) => [doc.id, String(doc.data().name ?? "Unassigned")]));
  const leaves = snap.docs.map((doc) => mapLeave(doc.id, doc.data()))
    .filter((leave) => leave.startDate <= bounds.to && leave.endDate >= bounds.from)
    .filter((leave) => !departmentId || leave.departmentId === departmentId)
    .filter((leave) => !employeeId || leave.employeeId === employeeId)
    .filter((leave) => !leaveType || leave.type === leaveType);
  const byStatus = (status: string) => leaves.filter((leave) => leave.status === status).length;
  const types = new Map<string, number>();
  const departments = new Map<string, number>();
  leaves.forEach((leave) => {
    types.set(leave.type, (types.get(leave.type) ?? 0) + 1);
    const department = departmentNames.get(leave.departmentId) ?? "Unassigned";
    departments.set(department, (departments.get(department) ?? 0) + 1);
  });
  const months = new Map<string, number>();
  leaves.forEach((leave) => months.set(leave.startDate.slice(0, 7), (months.get(leave.startDate.slice(0, 7)) ?? 0) + 1));
  return {
    total: leaves.length,
    approved: byStatus("approved"),
    pending: byStatus("pending"),
    rejected: byStatus("rejected"),
    unpaidDays: leaves.filter((leave) => leave.status === "approved" && leave.type === "unpaid").reduce((sum, leave) => sum + leave.days, 0),
    capped: false,
    types: [...types.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    departments: [...departments.entries()].map(([name, count]) => ({ name, count })),
    trend: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({ month, count })),
    upcoming: leaves.filter((leave) => leave.status === "approved" && leave.endDate >= today).sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, 8).map((leave) => ({
      name: leave.employeeName,
      code: leave.employeeCode,
      type: leave.type,
      from: leave.startDate,
      to: leave.endDate,
    })),
  };
}

async function payrollAnalytics(period: string, departmentId: string) {
  const [runs, records] = await Promise.all([
    adminDb().collection("payrollRuns").orderBy(FieldPath.documentId()).get(),
    adminDb().collection("payrollRecords").where("period", "==", period).limit(500).get(),
  ]);
  const rows = records.docs.map((doc) => doc.data()).filter((item) => !departmentId || item.departmentId === departmentId);
  const sum = (pick: (item: FirebaseFirestore.DocumentData) => number) => Math.round(rows.reduce((total, item) => total + pick(item), 0) * 100) / 100;
  const employer = sum((item) => (Array.isArray(item.lines) ? item.lines : []).filter((line: { kind?: string; amount?: number }) => line.kind === "employer").reduce((total: number, line: { amount?: number }) => total + Number(line.amount ?? 0), 0));
  const departments = new Map<string, number>();
  rows.forEach((item) => {
    const name = String(item.departmentName || "Unassigned");
    departments.set(name, (departments.get(name) ?? 0) + Number(item.net ?? 0));
  });
  const trend = runs.docs.map((doc) => ({ period: doc.id, net: Number(doc.data().net ?? 0), gross: Number(doc.data().gross ?? 0) })).sort((a, b) => a.period.localeCompare(b.period));
  const revisions = await adminDb().collection("employeeSalaryProfiles").limit(200).get();
  const revisionTrend = new Map<string, number>();
  revisions.docs.forEach((doc) => {
    const items = Array.isArray(doc.data().revisions) ? doc.data().revisions as { effectiveFrom?: string }[] : [];
    items.forEach((item) => {
      if (!item.effectiveFrom) return;
      revisionTrend.set(item.effectiveFrom.slice(0, 7), (revisionTrend.get(item.effectiveFrom.slice(0, 7)) ?? 0) + 1);
    });
  });
  return {
    period,
    source: "Stored payroll runs and records. These figures are not recalculated.",
    gross: sum((item) => Number(item.gross ?? 0)),
    net: sum((item) => Number(item.net ?? 0)),
    deductions: sum((item) => Number(item.totalDeductions ?? 0)),
    employer,
    paid: rows.filter((item) => item.status === "PAID").length,
    pending: rows.filter((item) => item.status === "PENDING_APPROVAL").length,
    capped: records.size === 500,
    departments: [...departments.entries()].map(([name, total]) => ({ name, total: Math.round(total * 100) / 100 })),
    trend,
    revisions: [...revisionTrend.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({ month, count })),
  };
}

async function businessInsights(bounds: { from: string; to: string }, departmentId: string, today: string, timezone: string) {
  const attendance = await attendanceAnalytics(bounds, departmentId, today, timezone);
  const [currentRun, previousRun] = await Promise.all([
    adminDb().collection("payrollRuns").doc(bounds.to.slice(0, 7)).get(),
    adminDb().collection("payrollRuns").doc(shiftMonths(bounds.to, -1).slice(0, 7)).get(),
  ]);
  const insights: { title: string; detail: string }[] = [];
  if (attendance.totals.late > 0) insights.push({ title: "Late arrivals were recorded", detail: `${attendance.totals.late} late marks are in this range. Open the late arrival report to see who they belong to.` });
  const busiest = attendance.departments.slice().sort((a, b) => b.absent - a.absent)[0];
  if (busiest && busiest.absent >= 2) insights.push({ title: "Absences are concentrated", detail: `${busiest.name} has ${busiest.absent} absent marks in this range.` });
  const half = Math.floor(attendance.daily.length / 2);
  if (half > 0) {
    const earlier = attendance.daily.slice(0, half).reduce((sum, day) => sum + day.present, 0);
    const later = attendance.daily.slice(half).reduce((sum, day) => sum + day.present, 0);
    if (earlier > 0 && later > earlier) insights.push({ title: "Attendance improved", detail: `Present marks rose from ${earlier} in the first half of the range to ${later} in the second.` });
    if (later > 0 && earlier > later) insights.push({ title: "Attendance declined", detail: `Present marks fell from ${earlier} in the first half of the range to ${later} in the second.` });
  }
  if (attendance.totals.overtime > 0) insights.push({ title: "Overtime was recorded", detail: `${Math.round((attendance.totals.overtime / 60) * 10) / 10} overtime hours are on attendance records. Payroll pays overtime only when the payroll policy says so.` });
  const incomplete = attendance.live.filter((row) => row.status === "incomplete").length;
  if (incomplete > 0) insights.push({ title: "Incomplete attendance", detail: `${incomplete} people on ${attendance.liveDate} have a punch that is still incomplete.` });
  if (currentRun.exists && previousRun.exists) {
    const current = Number(currentRun.data()?.net ?? 0);
    const previous = Number(previousRun.data()?.net ?? 0);
    if (previous > 0 && current !== previous) insights.push({ title: "Payroll cost changed", detail: `Stored net pay moved from ${previous} last month to ${current} this month.` });
  }
  const [missing, approvedLeave] = await Promise.all([
    adminDb().collection("employees").where("status", "==", "active").limit(200).get(),
    adminDb().collection("leaveApplications").where("status", "==", "approved").limit(100).get(),
  ]);
  const soon = addDays(today, 7);
  const concentration = approvedLeave.docs.filter((doc) => String(doc.data().startDate ?? "") <= soon && String(doc.data().endDate ?? "") >= today).length;
  if (concentration >= 3) insights.push({ title: "Leave is concentrated", detail: `${concentration} approved leaves overlap the next seven days.` });
  const gaps = missing.docs.filter((doc) => !doc.data().departmentId || !doc.data().shiftId || !doc.data().joiningDate).length;
  if (gaps > 0) insights.push({ title: "Employee records are incomplete", detail: `${gaps} active employees are missing a department, shift, or joining date.` });
  return { insights, message: insights.length ? "Each note comes from stored records in the selected range." : "Not enough history in this range to describe a trend." };
}
