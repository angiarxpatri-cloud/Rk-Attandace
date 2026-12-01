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

export function leaveLabel(type: string) {
  return LEAVE_LABELS[type as LeaveType] ?? type.replaceAll("-", " ");
}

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
  info_requested: "More information requested",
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

export function safeInternalPath(next: string | null) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\") || next.includes("://")) return null;
  const path = next.split("?")[0]?.split("#")[0] ?? "";
  if (!path.startsWith("/") || path.startsWith("//") || path.split("/").includes("..")) return null;
  return next;
}

export function destinationForRole(role: UserRole, next: string | null) {
  const target = safeInternalPath(next);
  if (!target) return homeForRole(role);
  const path = target.split("?")[0] ?? target;
  if (role === "employee") return path.startsWith("/employee") ? target : homeForRole(role);
  if (role === "kiosk") return path.startsWith("/kiosk") ? target : homeForRole(role);
  if (role === "hr_admin" && (path.startsWith("/admin/settings") || path.startsWith("/admin/users"))) return "/admin/dashboard";
  if (path.startsWith("/admin")) return target;
  return homeForRole(role);
}
