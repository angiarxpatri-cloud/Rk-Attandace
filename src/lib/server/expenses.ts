import "server-only";
import { createHash, randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { HR_ROLES, type SessionUser } from "@/types";
import { csvCell } from "@/lib/assets";
import {
  STANDARD_EXPENSE_CATEGORIES, advanceBalance, amountsArePartial, approvedTotal, averageMinutes, canDecide, claimTotal, duplicateClaimId, invalidApprovedAmount, isApprovalOverdue, money, needsManager,
} from "@/lib/expenses";
import { companyToday } from "@/lib/time";
import { adminDb } from "@/lib/firebase/admin";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso } from "@/lib/server/mappers";
import { notifyRoles, notifyUser } from "@/lib/server/notify";
import { getPayrollPolicy } from "@/lib/server/payroll";
import { rateLimit } from "@/lib/server/rate-limit";
import { getSettings } from "@/lib/server/settings";
import { assertDocument, signedReadUrl, uploadPrivate } from "@/lib/server/storage";

const HR = new Set(HR_ROLES);
const EDITABLE = new Set(["draft", "returned_for_correction"]);
const PAYABLE = new Set(["approved", "partially_approved", "payment_processing"]);

type ItemInput = { categoryId: string; expenseDate: string; amount: number; description: string; merchant: string; paymentMethod: string; notes: string };

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function isHr(actor: SessionUser) {
  return HR.has(actor.role);
}

function requireHr(actor: SessionUser) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can manage expense records.");
}

async function record(actor: SessionUser, action: string, entity: string, entityId: string, summary: string, before?: Record<string, unknown> | null, after?: Record<string, unknown> | null) {
  await adminDb().collection("expenseActivities").add({
    summary, action, entity, entityId, actorUid: actor.uid, actorName: actor.displayName, createdAt: FieldValue.serverTimestamp(),
  }).catch(() => undefined);
  await audit(actor, { action, entity, entityId, summary, module: "expenses", before, after }).catch(() => undefined);
}

async function nextCode(counter: string, prefix: string) {
  const ref = adminDb().collection("counters").doc(counter);
  const seq = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const next = Number(snap.data()?.seq ?? 0) + 1;
    tx.set(ref, { seq: next, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return next;
  });
  return `${prefix}-${String(seq).padStart(4, "0")}`;
}

async function userIdFor(employeeId: string) {
  if (!employeeId) return "";
  const snap = await adminDb().collection("users").where("employeeId", "==", employeeId).limit(1).get();
  return snap.docs[0]?.id ?? "";
}

async function today() {
  const settings = await getSettings();
  return companyToday(settings.timezone || "Asia/Kolkata");
}

export async function expenseSettings() {
  const [snap, payroll] = await Promise.all([adminDb().collection("expenseSettings").doc("current").get(), getPayrollPolicy()]);
  const data = snap.data() ?? {};
  const threshold = data.managerThreshold;
  const overdue = data.overdueDays;
  return {
    route: text(data.route),
    managerThreshold: Number.isFinite(Number(threshold)) && threshold !== null && threshold !== "" ? Number(threshold) : null,
    overdueDays: Number.isInteger(overdue) ? Number(overdue) : null,
    currency: payroll.currency || "INR",
  };
}

export async function saveExpenseSettings(actor: SessionUser, input: { route: string; managerThreshold: number | null; overdueDays: number | null }) {
  requireHr(actor);
  if (input.route && input.route !== "hr" && input.route !== "manager_then_hr") throw new ApiError(400, "Choose an approval route.");
  await adminDb().collection("expenseSettings").doc("current").set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "expense.settings", "expenseSettings", "current", "Updated expense approval settings.");
  return expenseSettings();
}

function categoryView(id: string, data: FirebaseFirestore.DocumentData) {
  const limit = data.limitAmount;
  return {
    id, name: text(data.name), receiptRequired: data.receiptRequired === true, limitAmount: Number.isFinite(Number(limit)) && limit !== null && limit !== "" ? Number(limit) : null,
    departmentIds: Array.isArray(data.departmentIds) ? data.departmentIds.map((item) => text(item)) : [], status: text(data.status || "active"),
  };
}

export async function listCategories(activeOnly = false) {
  const snap = await adminDb().collection("expenseCategories").get();
  let items = snap.docs.map((doc) => categoryView(doc.id, doc.data()));
  if (activeOnly) items = items.filter((item) => item.status === "active");
  return { items: items.sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function saveCategory(actor: SessionUser, id: string | null, input: { name: string; receiptRequired: boolean; limitAmount: number | null; departmentIds: string[]; status: string }) {
  requireHr(actor);
  const nameLower = input.name.trim().toLowerCase();
  const dup = await adminDb().collection("expenseCategories").where("nameLower", "==", nameLower).get();
  if (dup.docs.some((doc) => doc.id !== id)) throw new ApiError(409, "An expense category with this name already exists.");
  const ref = id ? adminDb().collection("expenseCategories").doc(id) : adminDb().collection("expenseCategories").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Category was not found.");
  await ref.set({
    ...input, name: input.name.trim(), nameLower, departmentIds: [...new Set(input.departmentIds.filter(Boolean))],
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, "expense.category", "expenseCategories", ref.id, `${id ? "Updated" : "Added"} expense category ${input.name}.`, current?.data() ? { name: text(current.data()?.name), status: text(current.data()?.status) } : null, { name: input.name, status: input.status });
  return categoryView(ref.id, (await ref.get()).data() ?? {});
}

export async function addStandardCategories(actor: SessionUser) {
  requireHr(actor);
  const existing = await adminDb().collection("expenseCategories").get();
  const names = new Set(existing.docs.map((doc) => text(doc.data().nameLower)));
  let added = 0;
  for (const name of STANDARD_EXPENSE_CATEGORIES) {
    if (names.has(name.toLowerCase())) continue;
    await adminDb().collection("expenseCategories").add({ name, nameLower: name.toLowerCase(), receiptRequired: false, limitAmount: null, departmentIds: [], status: "active", createdAt: FieldValue.serverTimestamp() });
    added += 1;
  }
  await record(actor, "expense.category.defaults", "expenseCategories", "defaults", `Added ${added} standard expense categories. No limits were applied.`);
  return listCategories();
}

function itemsOf(data: FirebaseFirestore.DocumentData) {
  const rows = Array.isArray(data.items) ? data.items : [];
  return rows.map((item) => ({
    categoryId: text(item.categoryId), categoryName: text(item.categoryName), expenseDate: text(item.expenseDate), amount: money(Number(item.amount ?? 0)),
    approvedAmount: item.approvedAmount === null || item.approvedAmount === undefined || item.approvedAmount === "" ? null : money(Number(item.approvedAmount)),
    description: text(item.description), merchant: text(item.merchant), paymentMethod: text(item.paymentMethod), notes: text(item.notes),
    overLimit: item.overLimit === true, receiptHashes: Array.isArray(item.receiptHashes) ? item.receiptHashes.map((hash: unknown) => text(hash)) : [],
  }));
}

function claimView(id: string, data: FirebaseFirestore.DocumentData, overdueDays: number | null) {
  const items = itemsOf(data);
  return {
    id, code: text(data.code), employeeId: text(data.employeeId), employeeName: text(data.employeeName), departmentId: text(data.departmentId), departmentName: text(data.departmentName),
    title: text(data.title), currency: text(data.currency), status: text(data.status || "draft"), approvalStage: text(data.approvalStage),
    paymentStatus: text(data.paymentStatus || "not_paid"), items, claimedAmount: money(Number(data.claimedAmount ?? 0)),
    approvedAmount: data.approvedAmount === null || data.approvedAmount === undefined || data.approvedAmount === "" ? null : money(Number(data.approvedAmount)),
    duplicateOf: text(data.duplicateOf), currentApproverId: text(data.currentApproverId), currentApproverName: text(data.currentApproverName),
    submittedAt: text(data.submittedAt), decidedAt: text(data.decidedAt), createdOn: text(data.createdOn), createdAt: iso(data.createdAt),
    overdue: isApprovalOverdue(text(data.submittedAt) || null, text(data.status), new Date(), overdueDays),
    tripReference: text(data.tripReference), clientReference: text(data.clientReference), advanceId: text(data.advanceId),
    paidAmount: data.paidAmount === null || data.paidAmount === undefined || data.paidAmount === "" ? null : money(Number(data.paidAmount)),
    paymentDate: text(data.paymentDate), paymentMethod: text(data.paymentMethod), paymentReference: text(data.paymentReference),
  };
}

async function loadClaim(id: string) {
  const snap = await adminDb().collection("expenseClaims").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Expense claim was not found.");
  return snap;
}

function canRead(actor: SessionUser, data: FirebaseFirestore.DocumentData) {
  if (isHr(actor)) return true;
  if (actor.employeeId && actor.employeeId === text(data.employeeId)) return true;
  if (actor.employeeId && actor.employeeId === text(data.currentApproverId)) return true;
  return false;
}

export async function listClaims(actor: SessionUser, filters: { q?: string; status?: string; paymentStatus?: string; departmentId?: string; employeeId?: string; categoryId?: string; from?: string; to?: string; queue?: boolean; page?: number }) {
  requireHr(actor);
  const [snap, settings] = await Promise.all([adminDb().collection("expenseClaims").get(), expenseSettings()]);
  let items = snap.docs.map((doc) => claimView(doc.id, doc.data(), settings.overdueDays));
  if (filters.status) items = items.filter((item) => item.status === filters.status);
  if (filters.paymentStatus) items = items.filter((item) => item.paymentStatus === filters.paymentStatus);
  if (filters.departmentId) items = items.filter((item) => item.departmentId === filters.departmentId);
  if (filters.employeeId) items = items.filter((item) => item.employeeId === filters.employeeId);
  if (filters.categoryId) items = items.filter((item) => item.items.some((line) => line.categoryId === filters.categoryId));
  if (filters.from) items = items.filter((item) => item.createdOn >= filters.from!);
  if (filters.to) items = items.filter((item) => item.createdOn <= filters.to!);
  const needle = (filters.q || "").trim().toLowerCase();
  if (needle) items = items.filter((item) => `${item.code} ${item.title} ${item.employeeName}`.toLowerCase().includes(needle));
  items.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const page = Math.max(0, filters.page ?? 0);
  return { items: items.slice(page * 25, page * 25 + 25), total: items.length, page, pageSize: 25, currency: settings.currency };
}

export async function myClaims(actor: SessionUser) {
  if (!actor.employeeId) throw new ApiError(404, "No employee profile is linked to this login.");
  const [snap, queue, settings] = await Promise.all([
    adminDb().collection("expenseClaims").where("employeeId", "==", actor.employeeId).get(),
    adminDb().collection("expenseClaims").where("currentApproverId", "==", actor.employeeId).get(),
    expenseSettings(),
  ]);
  const mine = snap.docs.map((doc) => claimView(doc.id, doc.data(), settings.overdueDays));
  const assigned = queue.docs.filter((doc) => text(doc.data().employeeId) !== actor.employeeId).map((doc) => claimView(doc.id, doc.data(), settings.overdueDays));
  return { items: mine.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")), assigned, currency: settings.currency };
}

export async function getClaim(actor: SessionUser, id: string) {
  const snap = await loadClaim(id);
  if (!canRead(actor, snap.data() ?? {})) throw new ApiError(403, "You cannot open this expense claim.");
  const [files, decisions, settings] = await Promise.all([
    adminDb().collection("expenseFiles").where("claimId", "==", id).get(),
    adminDb().collection("expenseApprovals").where("claimId", "==", id).get(),
    expenseSettings(),
  ]);
  return {
    claim: claimView(id, snap.data() ?? {}, settings.overdueDays),
    files: files.docs.map((doc) => ({ id: doc.id, name: text(doc.data().name), itemIndex: Number(doc.data().itemIndex ?? 0), createdAt: iso(doc.data().createdAt) })),
    decisions: decisions.docs.map((doc) => ({ id: doc.id, action: text(doc.data().action), reason: text(doc.data().reason), actorName: text(doc.data().actorName), from: text(doc.data().from), to: text(doc.data().to), createdAt: iso(doc.data().createdAt) })).sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? "")),
    currency: settings.currency,
  };
}

async function prepareItems(employeeDepartmentId: string, input: ItemInput[]) {
  if (input.length === 0) throw new ApiError(400, "Add at least one expense item.");
  const categories = await adminDb().collection("expenseCategories").get();
  const byId = new Map(categories.docs.map((doc) => [doc.id, doc.data()]));
  return input.map((item) => {
    if (!(item.amount > 0)) throw new ApiError(400, "Each expense amount must be greater than zero.");
    const category = byId.get(item.categoryId);
    if (!category || text(category.status) !== "active") throw new ApiError(400, "Choose an active expense category.");
    const departments = Array.isArray(category.departmentIds) ? category.departmentIds.map((value: unknown) => text(value)) : [];
    if (departments.length > 0 && !departments.includes(employeeDepartmentId)) throw new ApiError(403, "This category is not available for the employee's department.");
    const limit = category.limitAmount;
    const limitAmount = Number.isFinite(Number(limit)) && limit !== null && limit !== "" ? Number(limit) : null;
    return {
      categoryId: item.categoryId, categoryName: text(category.name), expenseDate: item.expenseDate, amount: money(item.amount), approvedAmount: null,
      description: item.description, merchant: item.merchant, paymentMethod: item.paymentMethod, notes: item.notes,
      overLimit: limitAmount !== null && money(item.amount) > money(limitAmount), receiptRequired: category.receiptRequired === true, receiptHashes: [] as string[],
    };
  });
}

export async function saveClaim(actor: SessionUser, id: string | null, input: { title: string; items: ItemInput[]; tripReference: string; clientReference: string; advanceId: string; clientRequestId: string }) {
  if (!actor.employeeId && !isHr(actor)) throw new ApiError(403, "You cannot create an expense claim.");
  const employeeId = actor.employeeId || "";
  if (!employeeId) throw new ApiError(400, "This login is not linked to an employee.");
  rateLimit(`expense:${actor.uid}`, 12, 10 * 60_000);
  if (!id && input.clientRequestId) {
    const existing = await adminDb().collection("expenseClaims").where("clientRequestId", "==", input.clientRequestId).limit(5).get();
    const match = existing.docs.find((doc) => text(doc.data().employeeId) === employeeId);
    if (match) return claimView(match.id, match.data() ?? {}, null);
  }
  const employee = await adminDb().collection("employees").doc(employeeId).get();
  if (!employee.exists) throw new ApiError(404, "Employee was not found.");
  const departmentId = text(employee.data()?.departmentId);
  const department = departmentId ? await adminDb().collection("departments").doc(departmentId).get() : null;
  const items = await prepareItems(departmentId, input.items);
  const payroll = await getPayrollPolicy();
  const ref = id ? adminDb().collection("expenseClaims").doc(id) : adminDb().collection("expenseClaims").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Expense claim was not found.");
  if (current && text(current.data()?.employeeId) !== employeeId) throw new ApiError(403, "You can edit only your own draft.");
  if (current && !EDITABLE.has(text(current.data()?.status))) throw new ApiError(409, "This claim can no longer be edited.");
  const keptHashes = itemsOf(current?.data() ?? {}).map((item) => item.receiptHashes);
  const stored = items.map((item, index) => ({ ...item, receiptHashes: keptHashes[index] ?? [] }));
  await ref.set({
    code: text(current?.data()?.code) || await nextCode("expenseClaim", "EXP"),
    employeeId, employeeName: text(employee.data()?.fullName), departmentId, departmentName: text(department?.data()?.name),
    title: input.title.trim(), items: stored, claimedAmount: claimTotal(stored.map((item) => item.amount)), approvedAmount: null,
    currency: payroll.currency || "INR", status: text(current?.data()?.status) || "draft", approvalStage: text(current?.data()?.approvalStage),
    paymentStatus: "not_paid", duplicateOf: "", currentApproverId: "", currentApproverName: "",
    tripReference: input.tripReference, clientReference: input.clientReference, advanceId: input.advanceId, clientRequestId: input.clientRequestId,
    submittedAt: "", decidedAt: "", createdOn: text(current?.data()?.createdOn) || await today(),
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, id ? "expense.draft" : "expense.create", "expenseClaims", ref.id, `${id ? "Updated" : "Created"} expense draft ${input.title}.`);
  const settings = await expenseSettings();
  return claimView(ref.id, (await ref.get()).data() ?? {}, settings.overdueDays);
}

export async function submitClaim(actor: SessionUser, id: string) {
  const snap = await loadClaim(id);
  const employeeId = actor.employeeId;
  if (!employeeId || text(snap.data()?.employeeId) !== employeeId) throw new ApiError(403, "You can submit only your own claim.");
  if (!EDITABLE.has(text(snap.data()?.status))) throw new ApiError(409, "This claim has already been submitted.");
  const settings = await expenseSettings();
  if (!settings.route) throw new ApiError(400, "An approval route has not been saved. A claim cannot be submitted yet.");
  const items = itemsOf(snap.data() ?? {});
  const files = await adminDb().collection("expenseFiles").where("claimId", "==", id).get();
  const hashesByItem = new Map<number, string[]>();
  for (const file of files.docs) {
    const index = Number(file.data().itemIndex ?? 0);
    hashesByItem.set(index, [...(hashesByItem.get(index) ?? []), text(file.data().hash)]);
  }
  const withHashes = items.map((item, index) => ({ ...item, receiptHashes: (hashesByItem.get(index) ?? []).filter(Boolean) }));
  for (const [index, item] of withHashes.entries()) {
    const category = await adminDb().collection("expenseCategories").doc(item.categoryId).get();
    if (category.data()?.receiptRequired === true && (hashesByItem.get(index) ?? []).filter(Boolean).length === 0) {
      throw new ApiError(400, `A receipt is required for ${item.categoryName}.`);
    }
  }
  const others = await adminDb().collection("expenseClaims").where("employeeId", "==", employeeId).get();
  const duplicateLines = (rows: ReturnType<typeof itemsOf>) => rows.map((item) => ({ date: item.expenseDate, amount: item.amount, categoryId: item.categoryId, receiptHashes: item.receiptHashes }));
  const duplicateOf = duplicateClaimId(
    { employeeId, items: duplicateLines(withHashes) },
    others.docs.filter((doc) => doc.id !== id && text(doc.data().status) !== "draft").map((doc) => ({ id: doc.id, employeeId, items: duplicateLines(itemsOf(doc.data())) })),
  );
  const total = claimTotal(withHashes.map((item) => item.amount));
  const managerNeeded = needsManager(settings.route, total, settings.managerThreshold);
  let stage = "pending_hr";
  let approverId = "";
  let approverName = "";
  if (managerNeeded) {
    const managerId = text((await adminDb().collection("employees").doc(employeeId).get()).data()?.reportingManagerId);
    if (!managerId) throw new ApiError(409, "This approval route needs a reporting manager, and none is saved on the employee.");
    if (managerId === employeeId) throw new ApiError(409, "The reporting manager cannot be the claimant.");
    const manager = await adminDb().collection("employees").doc(managerId).get();
    if (!manager.exists || text(manager.data()?.status) !== "active") throw new ApiError(409, "The reporting manager is not an active employee.");
    stage = "pending_manager";
    approverId = managerId;
    approverName = text(manager.data()?.fullName);
  }
  const now = new Date().toISOString();
  await snap.ref.update({
    status: "submitted", approvalStage: stage, items: withHashes, claimedAmount: total, duplicateOf, currentApproverId: approverId, currentApproverName: approverName,
    submittedAt: now, decidedAt: "", updatedAt: FieldValue.serverTimestamp(),
  });
  await adminDb().collection("expenseApprovals").add({ claimId: id, action: "submit", reason: duplicateOf ? `Flagged as similar to another claim.` : "", actorUid: actor.uid, actorName: actor.displayName, from: text(snap.data()?.status), to: "submitted", createdAt: FieldValue.serverTimestamp() });
  if (approverId) await notifyUser(await userIdFor(approverId), { title: "Expense approval pending", body: `${text(snap.data()?.code)} is waiting for your review.`, type: "expenses", href: "/employee/expenses", dedupeKey: `expense:${id}:submit:${stage}` });
  else await notifyRoles(HR_ROLES, { title: "Expense claim submitted", body: `${text(snap.data()?.code)} is waiting for HR review.`, type: "expenses", href: `/admin/expenses/${id}`, dedupeKey: `expense:${id}:submit:hr` });
  await record(actor, "expense.submit", "expenseClaims", id, `Submitted ${text(snap.data()?.code)}.`);
  return { id, status: "submitted", duplicateOf };
}

export async function decideClaim(actor: SessionUser, id: string, input: { action: string; reason: string; approvedAmounts: number[] }) {
  const snap = await loadClaim(id);
  const data = snap.data() ?? {};
  const stage = text(data.approvalStage);
  const currentStatus = text(data.status);
  const ownClaim = Boolean(actor.employeeId) && actor.employeeId === text(data.employeeId);
  const paymentRelease = input.action === "release" && currentStatus === "on_hold" && isHr(actor);
  if (ownClaim || (!paymentRelease && !canDecide({ actorEmployeeId: actor.employeeId, claimEmployeeId: text(data.employeeId), actorIsHr: isHr(actor), stage, currentApproverId: text(data.currentApproverId) }))) {
    throw new ApiError(403, "You cannot decide this claim.");
  }
  if (input.action === "release" ? currentStatus !== "on_hold" : !["submitted", "under_review"].includes(currentStatus)) throw new ApiError(409, "This claim is not awaiting that decision.");
  const items = itemsOf(data);
  let next = text(data.status);
  let nextStage = stage;
  let approverId = text(data.currentApproverId);
  let approverName = text(data.currentApproverName);
  let approvedAmount: number | null = null;
  let stored = items;
  if (input.action === "reject" || input.action === "return" || input.action === "hold") {
    if (input.reason.trim().length < 2) throw new ApiError(400, "Add a reason for this decision.");
  }
  if (input.action === "reject") {
    next = "rejected";
    nextStage = "decided";
    approverId = "";
    approverName = "";
  } else if (input.action === "return") {
    next = "returned_for_correction";
    nextStage = "";
    approverId = "";
    approverName = "";
  } else if (input.action === "hold") {
    next = "on_hold";
    nextStage = stage;
  } else if (input.action === "release") {
    const heldFrom = text(data.heldFrom);
    const restorable = ["submitted", "under_review", "approved", "partially_approved", "payment_processing"];
    next = restorable.includes(heldFrom) ? heldFrom : "under_review";
  } else if (input.action === "approve") {
    if (stage === "pending_manager") {
      next = "under_review";
      nextStage = "pending_hr";
      approverId = "";
      approverName = "";
    } else {
      const amounts = input.approvedAmounts.length === items.length ? input.approvedAmounts : items.map((item) => item.amount);
      if (amounts.length !== items.length) throw new ApiError(400, "Provide an approved amount for every item.");
      stored = items.map((item, index) => {
        const approved = money(amounts[index]);
        if (invalidApprovedAmount(item.amount, approved)) throw new ApiError(400, "An approved amount cannot exceed the claimed amount.");
        return { ...item, approvedAmount: approved };
      });
      const partial = amountsArePartial(stored.map((item) => ({ amount: item.amount, approvedAmount: item.approvedAmount ?? 0 })));
      if (partial && input.reason.trim().length < 2) throw new ApiError(400, "Explain why the approved amount differs from the claim.");
      approvedAmount = approvedTotal(stored);
      if (approvedAmount === null) throw new ApiError(400, "Approved amounts are incomplete.");
      next = partial ? "partially_approved" : "approved";
      nextStage = "decided";
      approverId = "";
      approverName = "";
    }
  } else throw new ApiError(400, "Choose a decision.");
  const now = new Date().toISOString();
  const update: Record<string, unknown> = {
    status: next, approvalStage: nextStage, items: stored, currentApproverId: approverId, currentApproverName: approverName,
    decidedAt: nextStage === "decided" ? now : text(data.decidedAt), updatedAt: FieldValue.serverTimestamp(),
  };
  if (input.action === "approve" && stage !== "pending_manager") update.approvedAmount = approvedAmount;
  if (input.action === "hold") update.heldFrom = currentStatus;
  if (input.action === "release") update.heldFrom = "";
  await adminDb().runTransaction(async (tx) => {
    const fresh = await tx.get(snap.ref);
    if (text(fresh.data()?.status) !== currentStatus || text(fresh.data()?.approvalStage) !== stage) throw new ApiError(409, "This claim was already decided.");
    tx.update(snap.ref, update);
    tx.set(adminDb().collection("expenseApprovals").doc(), { claimId: id, action: input.action, reason: input.reason.trim(), actorUid: actor.uid, actorName: actor.displayName, actorRole: actor.role, from: currentStatus, to: next, createdAt: FieldValue.serverTimestamp() });
  });
  const title = input.action === "approve" && stage === "pending_manager" ? "Expense moved to HR" : `Expense ${input.action}`;
  await notifyUser(await userIdFor(text(data.employeeId)), { title, body: `${text(data.code)} is now ${next.replaceAll("_", " ")}.`, type: "expenses", href: "/employee/expenses", dedupeKey: `expense:${id}:decision:${input.action}:${next}` });
  if (nextStage === "pending_hr") await notifyRoles(HR_ROLES, { title: "Expense ready for HR", body: `${text(data.code)} was approved by the reporting manager.`, type: "expenses", href: `/admin/expenses/${id}`, dedupeKey: `expense:${id}:hr` });
  await record(actor, `expense.${input.action}`, "expenseClaims", id, `${input.action} on ${text(data.code)}.`, { status: text(data.status) }, { status: next, approvedAmount });
  return { id, status: next };
}

export async function recordPayment(actor: SessionUser, id: string, input: { status: string; paidAmount: number | null; paymentDate: string; method: string; reference: string; remarks: string }) {
  requireHr(actor);
  const snap = await loadClaim(id);
  const status = text(snap.data()?.status);
  if (!PAYABLE.has(status) && text(snap.data()?.paymentStatus) !== "failed") throw new ApiError(409, "Record payment only after the claim is approved.");
  if (text(snap.data()?.paymentStatus) === "paid") throw new ApiError(409, "This reimbursement is already recorded as paid.");
  if ((input.status === "paid" || input.status === "failed") && input.remarks.trim().length < 2 && input.paidAmount !== null && money(input.paidAmount) !== money(Number(snap.data()?.approvedAmount ?? 0))) {
    throw new ApiError(400, "Explain the payment amount when it differs from the approved amount.");
  }
  const claimStatus = input.status === "paid" ? "paid" : input.status === "processing" ? "payment_processing" : input.status === "on_hold" ? "on_hold" : status;
  const paymentStatus = input.status === "processing" ? "processing" : input.status;
  const paymentUpdate: Record<string, unknown> = {
    status: claimStatus, paymentStatus, paidAmount: input.paidAmount, paymentDate: input.paymentDate, paymentMethod: input.method, paymentReference: input.reference.trim(), updatedAt: FieldValue.serverTimestamp(),
  };
  if (input.status === "on_hold") paymentUpdate.heldFrom = status;
  if (input.status === "paid") {
    if (input.paidAmount === null || input.paidAmount < 0) throw new ApiError(400, "Enter the amount paid.");
    if (!input.paymentDate || !input.reference.trim()) throw new ApiError(400, "Enter the payment date and reference.");
    const payment = adminDb().collection("reimbursementPayments").doc(id);
    await adminDb().runTransaction(async (tx) => {
      const existing = await tx.get(payment);
      if (existing.exists) throw new ApiError(409, "A payment record already exists for this claim.");
      const fresh = await tx.get(snap.ref);
      if (text(fresh.data()?.paymentStatus) === "paid") throw new ApiError(409, "This reimbursement is already recorded as paid.");
      tx.set(payment, {
        claimId: id, employeeId: text(snap.data()?.employeeId), approvedAmount: money(Number(snap.data()?.approvedAmount ?? 0)), paidAmount: money(input.paidAmount ?? 0),
        paymentDate: input.paymentDate, method: input.method, reference: input.reference.trim(), remarks: input.remarks.trim(), recordedBy: actor.uid, createdAt: FieldValue.serverTimestamp(),
      });
      tx.update(snap.ref, paymentUpdate);
    });
  } else {
    await snap.ref.update(paymentUpdate);
  }
  await notifyUser(await userIdFor(text(snap.data()?.employeeId)), { title: "Reimbursement updated", body: `${text(snap.data()?.code)} payment is ${paymentStatus.replaceAll("_", " ")}.`, type: "expenses", href: "/employee/expenses", dedupeKey: `expense:${id}:pay:${paymentStatus}:${input.reference}` });
  await record(actor, "expense.payment", "reimbursementPayments", id, `Payment for ${text(snap.data()?.code)} is ${paymentStatus}.`, { paymentStatus: text(snap.data()?.paymentStatus) }, { paymentStatus, paidAmount: input.paidAmount });
  return { id, paymentStatus };
}

export async function addReceipt(actor: SessionUser, id: string, itemIndex: number, file: { buffer: Buffer; contentType: string; name: string }) {
  const snap = await loadClaim(id);
  if (!actor.employeeId || text(snap.data()?.employeeId) !== actor.employeeId) throw new ApiError(403, "You can upload receipts only to your own claim.");
  if (!EDITABLE.has(text(snap.data()?.status))) throw new ApiError(409, "Receipts can be changed only while the claim is editable.");
  const items = itemsOf(snap.data() ?? {});
  if (!items[itemIndex]) throw new ApiError(400, "Choose an expense item for this receipt.");
  const detected = assertDocument(file.buffer, file.contentType);
  const hash = createHash("sha256").update(file.buffer).digest("hex");
  const path = `expenses/${id}/${randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 80) || "file"}`;
  await uploadPrivate(path, file.buffer, detected);
  const ref = adminDb().collection("expenseFiles").doc();
  await ref.set({ claimId: id, employeeId: actor.employeeId, itemIndex, path, name: file.name.slice(0, 160), contentType: detected, hash, uploadedBy: actor.uid, createdAt: FieldValue.serverTimestamp() });
  await record(actor, "expense.receipt", "expenseFiles", ref.id, `Uploaded a receipt for ${text(snap.data()?.code)}.`);
  return { id: ref.id };
}

export async function removeReceipt(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("expenseFiles").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Receipt was not found.");
  const claim = await loadClaim(text(snap.data()?.claimId));
  if (!actor.employeeId || text(claim.data()?.employeeId) !== actor.employeeId) throw new ApiError(403, "You can remove receipts only from your own claim.");
  if (!EDITABLE.has(text(claim.data()?.status))) throw new ApiError(409, "Receipts can be changed only while the claim is editable.");
  await snap.ref.delete();
  await record(actor, "expense.receipt.remove", "expenseFiles", id, `Removed a receipt from ${text(claim.data()?.code)}.`);
  return { id };
}

export async function openReceipt(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("expenseFiles").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Receipt was not found.");
  const claim = await loadClaim(text(snap.data()?.claimId));
  if (!canRead(actor, claim.data() ?? {})) throw new ApiError(403, "You cannot open this receipt.");
  return { url: await signedReadUrl(text(snap.data()?.path)) };
}

export async function expenseSummary(actor: SessionUser, filters: { from?: string; to?: string; departmentId?: string; employeeId?: string; categoryId?: string; status?: string; paymentStatus?: string }) {
  requireHr(actor);
  const listed = await listClaims(actor, { ...filters, page: 0 });
  const allSnap = await adminDb().collection("expenseClaims").get();
  const settings = await expenseSettings();
  let rows = allSnap.docs.map((doc) => claimView(doc.id, doc.data(), settings.overdueDays));
  if (filters.from) rows = rows.filter((item) => item.createdOn >= filters.from!);
  if (filters.to) rows = rows.filter((item) => item.createdOn <= filters.to!);
  if (filters.departmentId) rows = rows.filter((item) => item.departmentId === filters.departmentId);
  if (filters.employeeId) rows = rows.filter((item) => item.employeeId === filters.employeeId);
  if (filters.categoryId) rows = rows.filter((item) => item.items.some((line) => line.categoryId === filters.categoryId));
  if (filters.status) rows = rows.filter((item) => item.status === filters.status);
  if (filters.paymentStatus) rows = rows.filter((item) => item.paymentStatus === filters.paymentStatus);
  const sum = (pick: (row: ReturnType<typeof claimView>) => number) => money(rows.reduce((total, row) => total + pick(row), 0));
  const durations = rows.flatMap((row) => {
    if (!row.submittedAt || !row.decidedAt) return [];
    const minutes = Math.round((Date.parse(row.decidedAt) - Date.parse(row.submittedAt)) / 60_000);
    return Number.isFinite(minutes) && minutes >= 0 ? [minutes] : [];
  });
  const bucket = (values: string[]) => {
    const map = new Map<string, number>();
    for (const value of values) map.set(value || "Not recorded", (map.get(value || "Not recorded") ?? 0) + 1);
    return [...map.entries()].map(([name, count]) => ({ name, count }));
  };
  const months = new Map<string, number>();
  const categories = new Map<string, number>();
  for (const row of rows) {
    const month = (row.createdOn || "").slice(0, 7) || "Unknown";
    months.set(month, money((months.get(month) ?? 0) + row.claimedAmount));
    for (const item of row.items) categories.set(item.categoryName || "Uncategorised", money((categories.get(item.categoryName || "Uncategorised") ?? 0) + item.amount));
  }
  const departments = new Map<string, number>();
  const people = new Map<string, number>();
  for (const row of rows) {
    departments.set(row.departmentName || "No department", money((departments.get(row.departmentName || "No department") ?? 0) + row.claimedAmount));
    people.set(row.employeeName || "Unknown", money((people.get(row.employeeName || "Unknown") ?? 0) + row.claimedAmount));
  }
  return {
    total: rows.length,
    pending: rows.filter((row) => row.status === "submitted" || row.status === "under_review").length,
    approved: rows.filter((row) => row.status === "approved" || row.status === "partially_approved" || row.status === "paid" || row.status === "payment_processing").length,
    rejected: rows.filter((row) => row.status === "rejected").length,
    paid: rows.filter((row) => row.paymentStatus === "paid").length,
    paymentPending: rows.filter((row) => (row.status === "approved" || row.status === "partially_approved" || row.status === "payment_processing") && row.paymentStatus !== "paid").length,
    claimedAmount: sum((row) => row.claimedAmount),
    approvedAmount: sum((row) => row.approvedAmount ?? 0),
    outstanding: sum((row) => (row.status === "approved" || row.status === "partially_approved" || row.status === "payment_processing") && row.paymentStatus !== "paid" ? (row.approvedAmount ?? 0) : 0),
    averageApprovalMinutes: averageMinutes(durations),
    overdue: rows.filter((row) => row.overdue).length,
    overdueConfigured: settings.overdueDays !== null,
    currency: settings.currency,
    months: [...months.entries()].map(([name, amount]) => ({ name, amount })),
    categories: [...categories.entries()].map(([name, amount]) => ({ name, amount })),
    departments: [...departments.entries()].map(([name, amount]) => ({ name, amount })),
    employees: [...people.entries()].map(([name, amount]) => ({ name, amount })),
    statuses: bucket(rows.map((row) => row.status)),
    payments: bucket(rows.map((row) => row.paymentStatus)),
    page: listed,
  };
}

export async function expenseReport(actor: SessionUser, filters: { from?: string; to?: string; departmentId?: string; employeeId?: string; categoryId?: string; status?: string; paymentStatus?: string; format?: string }) {
  requireHr(actor);
  const summary = await expenseSummary(actor, filters);
  const rows = summary.page.total > summary.page.items.length ? (await listAll(actor, filters)) : summary.page.items;
  if (filters.format === "csv") {
    const header = ["Code", "Employee", "Department", "Title", "Claimed", "Approved", "Currency", "Status", "Payment"].map(csvCell).join(",");
    const lines = rows.map((item) => [item.code, item.employeeName, item.departmentName, item.title, item.claimedAmount, item.approvedAmount ?? "", item.currency, item.status, item.paymentStatus].map(csvCell).join(","));
    return { csv: `\uFEFF${[header, ...lines].join("\n")}` };
  }
  return { ...summary, rows };
}

async function listAll(actor: SessionUser, filters: { from?: string; to?: string; departmentId?: string; employeeId?: string; categoryId?: string; status?: string; paymentStatus?: string }) {
  const snap = await adminDb().collection("expenseClaims").get();
  const settings = await expenseSettings();
  let items = snap.docs.map((doc) => claimView(doc.id, doc.data(), settings.overdueDays));
  if (filters.from) items = items.filter((item) => item.createdOn >= filters.from!);
  if (filters.to) items = items.filter((item) => item.createdOn <= filters.to!);
  if (filters.departmentId) items = items.filter((item) => item.departmentId === filters.departmentId);
  if (filters.employeeId) items = items.filter((item) => item.employeeId === filters.employeeId);
  if (filters.categoryId) items = items.filter((item) => item.items.some((line) => line.categoryId === filters.categoryId));
  if (filters.status) items = items.filter((item) => item.status === filters.status);
  if (filters.paymentStatus) items = items.filter((item) => item.paymentStatus === filters.paymentStatus);
  return items;
}

export async function payrollExport(actor: SessionUser, period: string) {
  requireHr(actor);
  if (!/^\d{4}-\d{2}$/.test(period)) throw new ApiError(400, "Choose a payroll month.");
  const snap = await adminDb().collection("expenseClaims").get();
  const rows = snap.docs.map((doc) => claimView(doc.id, doc.data(), null)).filter((item) => (item.status === "approved" || item.status === "partially_approved" || item.status === "paid") && (item.decidedAt || item.createdOn).slice(0, 7) === period);
  const header = ["Claim", "EmployeeId", "Employee", "Approved", "Currency", "PaymentStatus", "PaymentReference"].map(csvCell).join(",");
  const lines = rows.map((item) => [item.code, item.employeeId, item.employeeName, item.approvedAmount ?? "", item.currency, item.paymentStatus, item.paymentReference].map(csvCell).join(","));
  return { csv: `\uFEFF${[header, ...lines].join("\n")}`, count: rows.length };
}

function advanceView(id: string, data: FirebaseFirestore.DocumentData, actual: number) {
  const issued = money(Number(data.issuedAmount ?? 0));
  return {
    id, code: text(data.code), employeeId: text(data.employeeId), employeeName: text(data.employeeName), purpose: text(data.purpose), status: text(data.status || "draft"),
    requestedAmount: money(Number(data.requestedAmount ?? 0)), approvedAmount: data.approvedAmount === null || data.approvedAmount === undefined || data.approvedAmount === "" ? null : money(Number(data.approvedAmount)),
    issuedAmount: issued, actualAmount: actual, balance: advanceBalance(issued, actual), currency: text(data.currency),
  };
}

export async function listAdvances(actor: SessionUser) {
  const snap = await adminDb().collection("travelAdvances").get();
  const claims = await adminDb().collection("expenseClaims").get();
  const rows = snap.docs.filter((doc) => isHr(actor) || text(doc.data().employeeId) === actor.employeeId);
  return { items: rows.map((doc) => {
    const actual = claims.docs.filter((claim) => text(claim.data().advanceId) === doc.id && ["approved", "partially_approved", "paid", "payment_processing"].includes(text(claim.data().status))).reduce((sum, claim) => sum + money(Number(claim.data().approvedAmount ?? 0)), 0);
    return advanceView(doc.id, doc.data(), actual);
  }) };
}

export async function saveAdvance(actor: SessionUser, input: { purpose: string; requestedAmount: number; clientRequestId: string }) {
  if (!actor.employeeId) throw new ApiError(400, "This login is not linked to an employee.");
  if (!(input.requestedAmount > 0)) throw new ApiError(400, "The requested advance must be greater than zero.");
  const existing = await adminDb().collection("travelAdvances").where("clientRequestId", "==", input.clientRequestId).limit(5).get();
  const match = existing.docs.find((doc) => text(doc.data().employeeId) === actor.employeeId);
  if (match) return advanceView(match.id, match.data() ?? {}, 0);
  const employee = await adminDb().collection("employees").doc(actor.employeeId).get();
  const payroll = await getPayrollPolicy();
  const ref = adminDb().collection("travelAdvances").doc();
  await ref.set({
    code: await nextCode("travelAdvance", "ADV"), employeeId: actor.employeeId, employeeName: text(employee.data()?.fullName), purpose: input.purpose.trim(), requestedAmount: money(input.requestedAmount),
    approvedAmount: null, issuedAmount: 0, status: "submitted", currency: payroll.currency || "INR", clientRequestId: input.clientRequestId, createdAt: FieldValue.serverTimestamp(),
  });
  await notifyRoles(HR_ROLES, { title: "Travel advance requested", body: `${text(employee.data()?.fullName)} requested an advance.`, type: "expenses", href: "/admin/expenses/advances", dedupeKey: `advance:${ref.id}:submit` });
  await record(actor, "expense.advance", "travelAdvances", ref.id, `Requested travel advance ${input.purpose}.`);
  return advanceView(ref.id, (await ref.get()).data() ?? {}, 0);
}

export async function decideAdvance(actor: SessionUser, id: string, input: { action: string; approvedAmount: number | null; reason: string }) {
  requireHr(actor);
  const snap = await adminDb().collection("travelAdvances").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Advance was not found.");
  if (text(snap.data()?.employeeId) === actor.employeeId) throw new ApiError(403, "You cannot decide your own advance.");
  if (text(snap.data()?.status) !== "submitted") throw new ApiError(409, "This advance is not awaiting a decision.");
  if (input.action === "reject" && input.reason.trim().length < 2) throw new ApiError(400, "Add a reason for the rejection.");
  const approved = input.action === "approve" ? money(input.approvedAmount ?? Number(snap.data()?.requestedAmount ?? 0)) : null;
  if (input.action === "approve" && (approved === null || approved < 0)) throw new ApiError(400, "Enter the approved advance.");
  await snap.ref.update({ status: input.action === "approve" ? "approved" : "rejected", approvedAmount: approved, decisionReason: input.reason.trim(), updatedAt: FieldValue.serverTimestamp() });
  await notifyUser(await userIdFor(text(snap.data()?.employeeId)), { title: "Travel advance updated", body: `${text(snap.data()?.code)} was ${input.action}d.`, type: "expenses", href: "/employee/expenses", dedupeKey: `advance:${id}:${input.action}` });
  await record(actor, "expense.advance.decision", "travelAdvances", id, `${input.action} travel advance ${text(snap.data()?.code)}.`);
  return { id, status: input.action === "approve" ? "approved" : "rejected" };
}

export async function issueAdvance(actor: SessionUser, id: string, input: { issuedAmount: number; reference: string }) {
  requireHr(actor);
  const snap = await adminDb().collection("travelAdvances").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Advance was not found.");
  if (text(snap.data()?.status) !== "approved") throw new ApiError(409, "Issue an advance only after it is approved.");
  if (!(input.issuedAmount > 0)) throw new ApiError(400, "Enter the issued amount.");
  await snap.ref.update({ status: "issued", issuedAmount: money(input.issuedAmount), issueReference: input.reference.trim(), updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "expense.advance.issue", "travelAdvances", id, `Recorded issued advance ${text(snap.data()?.code)}. This does not move money.`);
  return { id, status: "issued" };
}
