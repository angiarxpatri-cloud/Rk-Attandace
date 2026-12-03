import { addDays } from "@/lib/time";

export const EXIT_STATUSES = ["draft", "submitted", "under_review", "returned_for_correction", "approved", "rejected", "notice_period", "clearance_pending", "clearance_in_progress", "settlement_pending", "exit_completed", "withdrawn", "cancelled"] as const;
export const CLEARANCE_STATUSES = ["pending", "in_progress", "completed", "not_applicable", "blocked"] as const;
export const OPEN_EXIT = new Set(["draft", "submitted", "under_review", "returned_for_correction", "approved", "notice_period", "clearance_pending", "clearance_in_progress", "settlement_pending"]);

export const STANDARD_EXIT_REASONS = [
  "Better career opportunity",
  "Personal reasons",
  "Relocation",
  "Higher studies",
  "Health or family reasons",
  "Compensation",
  "Work environment",
  "Other",
] as const;

export const STANDARD_EXIT_QUESTIONS = [
  "What is the primary reason for leaving?",
  "How was your overall work experience?",
  "How was your relationship with your manager?",
  "Were you satisfied with compensation and benefits?",
  "Were you satisfied with the work environment?",
  "What improvements would you suggest?",
  "Would you recommend this organization to others?",
] as const;

export const STANDARD_CLEARANCE = [
  { name: "IT", items: ["Laptop returned", "Desktop or accessories returned", "Company mobile returned", "SIM card returned", "ID card returned", "Access permissions reviewed", "Email and system access reviewed"] },
  { name: "HR", items: ["Employee documents verified", "Attendance records reviewed", "Leave balance reviewed", "Exit interview completed", "Employment records updated"] },
  { name: "Finance", items: ["Salary dues reviewed", "Expense claims reviewed", "Salary advances reviewed", "Employee loans reviewed", "Other recoveries reviewed"] },
  { name: "Administration", items: ["Company assets returned", "Keys returned", "Access cards returned", "Other assigned items returned"] },
  { name: "Reporting manager", items: ["Work handover completed", "Pending tasks transferred", "Project responsibilities handed over", "Departmental approval completed"] },
] as const;

export function money(value: number) {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function noticeDeadline(resignationDate: string, days: number | null) {
  if (days === null || days < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(resignationDate)) return null;
  return addDays(resignationDate, days);
}

export function isShortNotice(proposed: string, deadline: string | null) {
  if (!deadline) return false;
  return proposed < deadline;
}

export function canDecideExit(input: { actorEmployeeId: string | null; employeeId: string; actorIsHr: boolean; stage: string; currentApproverId: string }) {
  if (input.actorEmployeeId && input.actorEmployeeId === input.employeeId) return false;
  if (input.stage === "pending_manager") return input.actorEmployeeId === input.currentApproverId;
  if (input.stage === "pending_hr") return input.actorIsHr;
  return false;
}

export function settlementTotals(lines: { kind: string; amount: number }[]) {
  const gross = money(lines.filter((line) => line.kind === "payable").reduce((sum, line) => sum + line.amount, 0));
  const deductions = money(lines.filter((line) => line.kind === "deduction").reduce((sum, line) => sum + line.amount, 0));
  return { gross, deductions, net: money(gross - deductions) };
}

export function clearanceComplete(tasks: { status: string }[]) {
  return tasks.length > 0 && tasks.every((task) => task.status === "completed" || task.status === "not_applicable");
}

export function daysBetween(start: string, end: string) {
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return Math.round((to - from) / 86_400_000);
}
