export const CLAIM_STATUSES = ["draft", "submitted", "under_review", "returned_for_correction", "approved", "partially_approved", "rejected", "payment_processing", "paid", "on_hold"] as const;
export const PAYMENT_STATUSES = ["not_paid", "processing", "paid", "failed", "on_hold"] as const;
export const OPEN_APPROVAL = new Set(["submitted", "under_review"]);
export const DECIDED = new Set(["approved", "partially_approved", "rejected", "payment_processing", "paid"]);

export const STANDARD_EXPENSE_CATEGORIES = [
  "Business Travel",
  "Accommodation",
  "Food and Meals",
  "Local Conveyance",
  "Fuel",
  "Internet and Mobile",
  "Office Supplies",
  "Client Meetings",
  "Training and Development",
  "Other Expenses",
] as const;

export function money(value: number) {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

export function claimTotal(amounts: number[]) {
  return money(amounts.reduce((sum, amount) => sum + amount, 0));
}

export function approvedTotal(items: { amount: number; approvedAmount: number | null }[]) {
  if (items.some((item) => item.approvedAmount === null)) return null;
  return claimTotal(items.map((item) => item.approvedAmount ?? 0));
}

export function amountsArePartial(items: { amount: number; approvedAmount: number }[]) {
  return items.some((item) => item.approvedAmount !== item.amount);
}

export function invalidApprovedAmount(claimed: number, approved: number) {
  return !Number.isFinite(approved) || approved < 0 || money(approved) > money(claimed);
}

export function canDecide(input: { actorEmployeeId: string | null; claimEmployeeId: string; actorIsHr: boolean; stage: string; currentApproverId: string }) {
  if (input.actorEmployeeId && input.actorEmployeeId === input.claimEmployeeId) return false;
  if (input.stage === "pending_manager") return input.actorEmployeeId === input.currentApproverId;
  if (input.stage === "pending_hr") return input.actorIsHr;
  return false;
}

export function needsManager(route: string, total: number, threshold: number | null) {
  if (route !== "manager_then_hr") return false;
  if (threshold === null) return true;
  return total >= threshold;
}

export function duplicateClaimId(current: { employeeId: string; items: { date: string; amount: number; categoryId: string; receiptHashes: string[] }[] }, others: { id: string; employeeId: string; items: { date: string; amount: number; categoryId: string; receiptHashes: string[] }[] }[]) {
  for (const other of others) {
    if (other.employeeId !== current.employeeId || other.id === "") continue;
    for (const item of current.items) {
      const same = other.items.some((candidate) => candidate.date === item.date && money(candidate.amount) === money(item.amount) && candidate.categoryId === item.categoryId);
      const sameReceipt = item.receiptHashes.some((hash) => hash && other.items.some((candidate) => candidate.receiptHashes.includes(hash)));
      if (same || sameReceipt) return other.id;
    }
  }
  return "";
}

export function isApprovalOverdue(submittedAt: string | null, status: string, now: Date, overdueDays: number | null) {
  if (overdueDays === null || overdueDays < 1 || !submittedAt) return false;
  if (!OPEN_APPROVAL.has(status)) return false;
  const started = Date.parse(submittedAt);
  if (!Number.isFinite(started)) return false;
  return now.getTime() - started > overdueDays * 86_400_000;
}

export function averageMinutes(values: number[]) {
  if (values.length === 0) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

export function advanceBalance(issued: number, actualApproved: number) {
  return money(issued - actualApproved);
}
