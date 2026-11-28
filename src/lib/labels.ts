import type { AttendanceStatus, EmploymentType, Gender, LeaveStatus, LeaveType, UserRole } from "@/types";

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: "Super Admin",
  hr_admin: "HR Admin",
  employee: "Employee",
  kiosk: "Attendance Kiosk",
};

export const GENDER_LABELS: Record<Gender, string> = {
  male: "Male",
  female: "Female",
  other: "Other",
};

export const EMPLOYMENT_LABELS: Record<EmploymentType, string> = {
  full_time: "Full time",
  part_time: "Part time",
  contract: "Contract",
  intern: "Intern",
};

export const LEAVE_LABELS: Record<LeaveType, string> = {
  casual: "Casual leave",
  sick: "Sick leave",
  earned: "Earned leave",
  unpaid: "Unpaid leave",
};

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  present: "Present",
  late: "Late",
  half_day: "Half day",
  absent: "Absent",
  on_leave: "On leave",
  weekly_off: "Weekly off",
  holiday: "Holiday",
  incomplete: "Incomplete",
};

export function homeForRole(role: UserRole) {
  if (role === "employee") return "/employee/dashboard";
  if (role === "kiosk") return "/kiosk";
  return "/admin/dashboard";
}

export function destinationForRole(role: UserRole, next: string | null) {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return homeForRole(role);
  if (role === "employee") return next.startsWith("/employee") ? next : homeForRole(role);
  if (role === "kiosk") return next.startsWith("/kiosk") ? next : homeForRole(role);
  if (role === "hr_admin" && (next.startsWith("/admin/settings") || next.startsWith("/admin/users"))) return "/admin/dashboard";
  if (next.startsWith("/admin")) return next;
  return homeForRole(role);
}
