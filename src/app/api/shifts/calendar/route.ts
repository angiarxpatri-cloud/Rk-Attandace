import { requireUser } from "@/lib/server/auth";
import { adminDb } from "@/lib/firebase/admin";
import { ApiError, withApi } from "@/lib/server/http";
import { mapEmployee, mapShift } from "@/lib/server/mappers";
import { holidayOn, mapAssignment, mapHoliday, shiftIdOn } from "@/lib/server/policies";
import { getSettings } from "@/lib/server/settings";
import { companyToday, eachDate, weekdayFromDateString } from "@/lib/time";

const COLORS = ["#4F46E5", "#059669", "#D97706", "#E11D48", "#0891B2", "#7C3AED"];

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin", "employee"]);
    const url = new URL(request.url);
    const settings = await getSettings();
    const today = companyToday(settings.timezone);
    const from = url.searchParams.get("from") || today;
    const to = url.searchParams.get("to") || today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw new ApiError(400, "Choose a valid date range.");
    const dates = eachDate(from, to);
    if (dates.length > 31) throw new ApiError(400, "Choose a range of 31 days or less.");
    let employeeId = url.searchParams.get("employeeId") || "";
    if (actor.role === "employee") {
      if (!actor.employeeId) throw new ApiError(403, "No employee profile is linked to this login.");
      employeeId = actor.employeeId;
    }
    const departmentId = actor.role === "employee" ? "" : url.searchParams.get("departmentId") || "";
    const shiftFilter = url.searchParams.get("shiftId") || "";
    const [employeesSnap, shiftSnap, holidaySnap, assignmentSnap] = await Promise.all([
      adminDb().collection("employees").get(),
      adminDb().collection("shifts").get(),
      adminDb().collection("holidays").get(),
      adminDb().collection("shiftAssignments").get(),
    ]);
    const shifts = shiftSnap.docs.map((doc) => mapShift(doc.id, doc.data()));
    const color = new Map(shifts.map((shift, index) => [shift.id, COLORS[index % COLORS.length]]));
    const holidays = holidaySnap.docs.map((doc) => mapHoliday(doc.id, doc.data()));
    const assignments = assignmentSnap.docs.map((doc) => mapAssignment(doc.id, doc.data()));
    const rows = employeesSnap.docs.map((doc) => mapEmployee(doc.id, doc.data()))
      .filter((employee) => employee.status !== "terminated")
      .filter((employee) => !employeeId || employee.id === employeeId)
      .filter((employee) => !departmentId || employee.departmentId === departmentId)
      .map((employee) => ({
        employee,
        days: dates.map((date) => {
          const shiftId = shiftIdOn(assignments, employee.id, date, employee.shiftId);
          const shift = shifts.find((item) => item.id === shiftId);
          const weekday = weekdayFromDateString(date);
          const weeklyOff = (employee.weeklyOff.length ? employee.weeklyOff : shift?.weeklyOff ?? []).includes(weekday);
          return {
            date,
            shiftId,
            shiftName: shift?.name ?? "Office hours",
            color: color.get(shiftId) ?? "#64748B",
            weeklyOff,
            holiday: holidayOn(holidays, employee.departmentId, date),
            changed: assignments.some((item) => item.employeeId === employee.id && item.effectiveDate === date),
          };
        }),
      }))
      .filter((row) => !shiftFilter || row.days.some((day) => day.shiftId === shiftFilter));
    return Response.json({ dates, rows, shifts });
  });
}
