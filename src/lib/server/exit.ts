import "server-only";
import { randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { jsPDF } from "jspdf";
import { HR_ROLES, type SessionUser } from "@/types";
import { allocationIsOpen, csvCell } from "@/lib/assets";
import {
  OPEN_EXIT, STANDARD_CLEARANCE, STANDARD_EXIT_QUESTIONS, STANDARD_EXIT_REASONS, canDecideExit, clearanceComplete, daysBetween, isShortNotice, money, noticeDeadline, settlementTotals,
} from "@/lib/exit";
import { companyToday } from "@/lib/time";
import { adminDb } from "@/lib/firebase/admin";
import { returnAsset } from "@/lib/server/assets";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso } from "@/lib/server/mappers";
import { notifyRoles, notifyUser } from "@/lib/server/notify";
import { updateEmployee } from "@/lib/server/people";
import { rateLimit } from "@/lib/server/rate-limit";
import { getSettings } from "@/lib/server/settings";
import { assertDocument, signedReadUrl, uploadPrivate } from "@/lib/server/storage";

const HR = new Set(HR_ROLES);
const EDITABLE = new Set(["draft", "returned_for_correction"]);

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function isHr(actor: SessionUser) {
  return HR.has(actor.role);
}

function requireHr(actor: SessionUser) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can manage exits.");
}

function rejectSecrets(value: string) {
  if (/password|passwd|secret key|api key/i.test(value)) throw new ApiError(400, "Do not put passwords or access secrets in handover notes.");
}

async function record(actor: SessionUser, action: string, entity: string, entityId: string, summary: string, before?: Record<string, unknown> | null, after?: Record<string, unknown> | null) {
  await adminDb().collection("exitActivities").add({ summary, action, entity, entityId, actorUid: actor.uid, actorName: actor.displayName, createdAt: FieldValue.serverTimestamp() }).catch(() => undefined);
  await audit(actor, { action, entity, entityId, summary, module: "exit", before, after }).catch(() => undefined);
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

async function today() {
  return companyToday((await getSettings()).timezone || "Asia/Kolkata");
}

async function userIdFor(employeeId: string) {
  if (!employeeId) return "";
  const snap = await adminDb().collection("users").where("employeeId", "==", employeeId).limit(1).get();
  return snap.docs[0]?.id ?? "";
}

function nullableInt(value: unknown) {
  return Number.isInteger(value) ? Number(value) : null;
}

export async function exitSettings() {
  const snap = await adminDb().collection("exitSettings").doc("current").get();
  const data = snap.data() ?? {};
  const rows = Array.isArray(data.departmentNotice) ? data.departmentNotice : [];
  return {
    route: text(data.route),
    standardNoticeDays: nullableInt(data.standardNoticeDays),
    departmentNotice: rows.map((row) => ({ departmentId: text(row.departmentId), days: Number(row.days ?? 0) })).filter((row) => row.departmentId),
    reminderDays: nullableInt(data.reminderDays),
    questions: Array.isArray(data.questions) ? data.questions.map((item: unknown) => text(item)).filter(Boolean) : [],
  };
}

export async function saveExitSettings(actor: SessionUser, input: { route: string; standardNoticeDays: number | null; departmentNotice: { departmentId: string; days: number }[]; reminderDays: number | null; questions: string[] }) {
  requireHr(actor);
  await adminDb().collection("exitSettings").doc("current").set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "exit.settings", "exitSettings", "current", "Updated exit settings.");
  return exitSettings();
}

export async function addStandardQuestions(actor: SessionUser) {
  requireHr(actor);
  const current = await exitSettings();
  const questions = [...new Set([...current.questions, ...STANDARD_EXIT_QUESTIONS])];
  await adminDb().collection("exitSettings").doc("current").set({ questions, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "exit.questions", "exitSettings", "current", "Added the suggested exit-interview questions.");
  return exitSettings();
}

export async function listReasons(activeOnly = false) {
  const snap = await adminDb().collection("exitReasons").get();
  let items = snap.docs.map((doc) => ({ id: doc.id, name: text(doc.data().name), status: text(doc.data().status || "active") }));
  if (activeOnly) items = items.filter((item) => item.status === "active");
  return { items: items.sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function saveReason(actor: SessionUser, id: string | null, input: { name: string; status: string }) {
  requireHr(actor);
  const nameLower = input.name.trim().toLowerCase();
  const dup = await adminDb().collection("exitReasons").where("nameLower", "==", nameLower).get();
  if (dup.docs.some((doc) => doc.id !== id)) throw new ApiError(409, "That resignation reason already exists.");
  const ref = id ? adminDb().collection("exitReasons").doc(id) : adminDb().collection("exitReasons").doc();
  if (id && !(await ref.get()).exists) throw new ApiError(404, "Reason was not found.");
  await ref.set({ name: input.name.trim(), nameLower, status: input.status, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "exit.reason", "exitReasons", ref.id, `${id ? "Updated" : "Added"} resignation reason ${input.name}.`);
  return { id: ref.id, name: input.name.trim(), status: input.status };
}

export async function addStandardReasons(actor: SessionUser) {
  requireHr(actor);
  const existing = await adminDb().collection("exitReasons").get();
  const names = new Set(existing.docs.map((doc) => text(doc.data().nameLower)));
  let added = 0;
  for (const name of STANDARD_EXIT_REASONS) {
    if (names.has(name.toLowerCase())) continue;
    await adminDb().collection("exitReasons").add({ name, nameLower: name.toLowerCase(), status: "active", createdAt: FieldValue.serverTimestamp() });
    added += 1;
  }
  await record(actor, "exit.reason.defaults", "exitReasons", "defaults", `Added ${added} suggested resignation reasons.`);
  return listReasons();
}

export async function listTemplates() {
  const snap = await adminDb().collection("exitClearanceTemplates").get();
  return { items: snap.docs.map((doc) => ({ id: doc.id, name: text(doc.data().name), status: text(doc.data().status || "active"), items: Array.isArray(doc.data().items) ? doc.data().items.map((item: unknown) => text(item)) : [] })) };
}

export async function saveTemplate(actor: SessionUser, id: string | null, input: { name: string; items: string[]; status: string }) {
  requireHr(actor);
  const ref = id ? adminDb().collection("exitClearanceTemplates").doc(id) : adminDb().collection("exitClearanceTemplates").doc();
  if (id && !(await ref.get()).exists) throw new ApiError(404, "Clearance template was not found.");
  await ref.set({ name: input.name.trim(), items: input.items, status: input.status, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "exit.template", "exitClearanceTemplates", ref.id, `${id ? "Updated" : "Added"} clearance template ${input.name}.`);
  return { id: ref.id };
}

export async function addStandardClearance(actor: SessionUser) {
  requireHr(actor);
  const existing = await adminDb().collection("exitClearanceTemplates").get();
  const names = new Set(existing.docs.map((doc) => text(doc.data().name).toLowerCase()));
  let added = 0;
  for (const group of STANDARD_CLEARANCE) {
    if (names.has(group.name.toLowerCase())) continue;
    await adminDb().collection("exitClearanceTemplates").add({ name: group.name, items: [...group.items], status: "active", createdAt: FieldValue.serverTimestamp() });
    added += 1;
  }
  await record(actor, "exit.template.defaults", "exitClearanceTemplates", "defaults", `Added ${added} suggested clearance groups. Nothing was marked complete.`);
  return listTemplates();
}

function requestView(id: string, data: FirebaseFirestore.DocumentData, todayValue: string) {
  const approved = text(data.approvedLastWorkingDay);
  const actual = text(data.actualLastWorkingDay);
  const start = text(data.noticeStart) || text(data.submittedOn);
  return {
    id, code: text(data.code), employeeId: text(data.employeeId), employeeName: text(data.employeeName), employeeCode: text(data.employeeCode),
    departmentId: text(data.departmentId), departmentName: text(data.departmentName), designationId: text(data.designationId), designationName: text(data.designationName),
    joiningDate: text(data.joiningDate), reasonId: text(data.reasonId), reasonName: text(data.reasonName), explanation: text(data.explanation), remarks: text(data.remarks),
    status: text(data.status || "draft"), approvalStage: text(data.approvalStage), proposedLastWorkingDay: text(data.proposedLastWorkingDay), approvedLastWorkingDay: approved, actualLastWorkingDay: actual,
    noticeDays: nullableInt(data.noticeDays), noticeDeadline: text(data.noticeDeadline), shortNotice: data.shortNotice === true, noticeStart: start,
    noticeServed: start && (actual || approved) ? daysBetween(start, actual || approved) : null,
    noticeRemaining: approved && approved >= todayValue ? daysBetween(todayValue, approved) : approved ? 0 : null,
    submittedOn: text(data.submittedOn), createdOn: text(data.createdOn), createdAt: iso(data.createdAt), currentApproverId: text(data.currentApproverId),
    withdrawalStatus: text(data.withdrawalStatus), withdrawalReason: text(data.withdrawalReason),
  };
}

async function loadRequest(id: string) {
  const snap = await adminDb().collection("resignationRequests").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Resignation was not found.");
  return snap;
}

function canRead(actor: SessionUser, data: FirebaseFirestore.DocumentData) {
  if (isHr(actor)) return true;
  if (actor.employeeId && actor.employeeId === text(data.employeeId)) return true;
  if (actor.employeeId && actor.employeeId === text(data.currentApproverId)) return true;
  return false;
}

async function resolvedNotice(departmentId: string) {
  const settings = await exitSettings();
  const match = settings.departmentNotice.find((row) => row.departmentId === departmentId);
  return { settings, days: match ? match.days : settings.standardNoticeDays };
}

export async function saveResignation(actor: SessionUser, id: string | null, input: { reasonId: string; explanation: string; proposedLastWorkingDay: string; remarks: string; clientRequestId: string }) {
  if (!actor.employeeId) throw new ApiError(400, "This login is not linked to an employee.");
  rateLimit(`exit:${actor.uid}`, 8, 10 * 60_000);
  const employee = await adminDb().collection("employees").doc(actor.employeeId).get();
  if (!employee.exists || text(employee.data()?.status) !== "active") throw new ApiError(409, "Only an active employee can draft a resignation.");
  const reason = await adminDb().collection("exitReasons").doc(input.reasonId).get();
  if (!reason.exists || text(reason.data()?.status) !== "active") throw new ApiError(400, "Choose an active resignation reason.");
  const day = await today();
  if (input.proposedLastWorkingDay < day && !id) throw new ApiError(400, "The proposed last working day cannot be before today.");
  if (!id) {
    const existing = await adminDb().collection("resignationRequests").where("employeeId", "==", actor.employeeId).get();
    const replay = existing.docs.find((doc) => text(doc.data().clientRequestId) === input.clientRequestId);
    if (replay) return requestView(replay.id, replay.data() ?? {}, day);
    if (existing.docs.some((doc) => OPEN_EXIT.has(text(doc.data().status)))) throw new ApiError(409, "An open resignation already exists for this employee.");
  }
  const departmentId = text(employee.data()?.departmentId);
  const designationId = text(employee.data()?.designationId);
  const [department, designation, notice] = await Promise.all([
    departmentId ? adminDb().collection("departments").doc(departmentId).get() : Promise.resolve(null),
    designationId ? adminDb().collection("designations").doc(designationId).get() : Promise.resolve(null),
    resolvedNotice(departmentId),
  ]);
  const deadline = noticeDeadline(day, notice.days);
  const ref = id ? adminDb().collection("resignationRequests").doc(id) : adminDb().collection("resignationRequests").doc();
  const current = id ? await ref.get() : null;
  if (id && (!current?.exists || text(current.data()?.employeeId) !== actor.employeeId)) throw new ApiError(403, "You can edit only your own draft.");
  if (current && !EDITABLE.has(text(current.data()?.status))) throw new ApiError(409, "This resignation can no longer be edited.");
  await ref.set({
    code: text(current?.data()?.code) || await nextCode("resignation", "RSG"),
    employeeId: actor.employeeId, employeeName: text(employee.data()?.fullName), employeeCode: text(employee.data()?.employeeCode),
    departmentId, departmentName: text(department?.data()?.name), designationId, designationName: text(designation?.data()?.name),
    joiningDate: text(employee.data()?.joiningDate), reasonId: input.reasonId, reasonName: text(reason.data()?.name), explanation: input.explanation.trim(), remarks: input.remarks,
    proposedLastWorkingDay: input.proposedLastWorkingDay, approvedLastWorkingDay: "", actualLastWorkingDay: "",
    noticeDays: notice.days, noticeDeadline: deadline ?? "", shortNotice: isShortNotice(input.proposedLastWorkingDay, deadline),
    status: text(current?.data()?.status) || "draft", approvalStage: "", clientRequestId: input.clientRequestId,
    createdOn: text(current?.data()?.createdOn) || day, createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, id ? "exit.draft" : "exit.create", "resignationRequests", ref.id, `${id ? "Updated" : "Created"} resignation draft.`);
  return requestView(ref.id, (await ref.get()).data() ?? {}, day);
}

export async function submitResignation(actor: SessionUser, id: string) {
  const snap = await loadRequest(id);
  if (!actor.employeeId || text(snap.data()?.employeeId) !== actor.employeeId) throw new ApiError(403, "You can submit only your own resignation.");
  if (!EDITABLE.has(text(snap.data()?.status))) throw new ApiError(409, "This resignation was already submitted.");
  const settings = await exitSettings();
  if (!settings.route) throw new ApiError(400, "An approval route has not been saved. A resignation cannot be submitted yet.");
  let stage = "pending_hr";
  let approverId = "";
  let approverName = "";
  if (settings.route === "manager_then_hr") {
    const managerId = text((await adminDb().collection("employees").doc(actor.employeeId).get()).data()?.reportingManagerId);
    if (!managerId) throw new ApiError(409, "This approval route needs a reporting manager, and none is saved on the employee.");
    if (managerId === actor.employeeId) throw new ApiError(409, "The reporting manager cannot be the employee.");
    const manager = await adminDb().collection("employees").doc(managerId).get();
    if (!manager.exists || text(manager.data()?.status) !== "active") throw new ApiError(409, "The reporting manager is not an active employee.");
    stage = "pending_manager";
    approverId = managerId;
    approverName = text(manager.data()?.fullName);
  }
  const day = await today();
  const notice = await resolvedNotice(text(snap.data()?.departmentId));
  const deadline = noticeDeadline(day, notice.days);
  await snap.ref.update({
    status: "submitted", approvalStage: stage, currentApproverId: approverId, currentApproverName: approverName, submittedOn: day,
    noticeDays: notice.days, noticeDeadline: deadline ?? "", shortNotice: isShortNotice(text(snap.data()?.proposedLastWorkingDay), deadline), updatedAt: FieldValue.serverTimestamp(),
  });
  await adminDb().collection("resignationApprovals").add({ requestId: id, action: "submit", reason: "", actorUid: actor.uid, actorName: actor.displayName, actorRole: actor.role, to: "submitted", createdAt: FieldValue.serverTimestamp() });
  if (approverId) await notifyUser(await userIdFor(approverId), { title: "Resignation approval pending", body: `${text(snap.data()?.code)} is waiting for your review.`, type: "exit", href: `/employee/exit/${id}`, dedupeKey: `exit:${id}:submit:${stage}` });
  else await notifyRoles(HR_ROLES, { title: "Resignation submitted", body: `${text(snap.data()?.employeeName)} submitted ${text(snap.data()?.code)}.`, type: "exit", href: `/admin/exit/${id}`, dedupeKey: `exit:${id}:submit:hr` });
  await record(actor, "exit.submit", "resignationRequests", id, `Submitted ${text(snap.data()?.code)}. The employee account was not deactivated.`);
  return { id, status: "submitted" };
}

export async function myResignations(actor: SessionUser) {
  if (!actor.employeeId) throw new ApiError(404, "No employee profile is linked to this login.");
  const [own, queue, day] = await Promise.all([
    adminDb().collection("resignationRequests").where("employeeId", "==", actor.employeeId).get(),
    adminDb().collection("resignationRequests").where("currentApproverId", "==", actor.employeeId).get(),
    today(),
  ]);
  return {
    items: own.docs.map((doc) => requestView(doc.id, doc.data(), day)),
    assigned: queue.docs.filter((doc) => text(doc.data().employeeId) !== actor.employeeId).map((doc) => requestView(doc.id, doc.data(), day)),
    noticeConfigured: (await exitSettings()).standardNoticeDays !== null || (await exitSettings()).departmentNotice.length > 0,
  };
}

export async function listResignations(actor: SessionUser) {
  requireHr(actor);
  const [snap, day] = await Promise.all([adminDb().collection("resignationRequests").get(), today()]);
  return { items: snap.docs.map((doc) => requestView(doc.id, doc.data(), day)) };
}

export async function getResignation(actor: SessionUser, id: string) {
  const snap = await loadRequest(id);
  if (!canRead(actor, snap.data() ?? {})) throw new ApiError(403, "You cannot open this resignation.");
  const day = await today();
  const employeeId = text(snap.data()?.employeeId);
  const [tasks, interview, handover, settlement, documents, access, approvals, allocations, expenses] = await Promise.all([
    adminDb().collection("exitClearanceTasks").where("requestId", "==", id).get(),
    adminDb().collection("exitInterviews").doc(id).get(),
    adminDb().collection("handoverTasks").where("requestId", "==", id).get(),
    adminDb().collection("finalSettlements").doc(id).get(),
    adminDb().collection("exitDocuments").where("requestId", "==", id).get(),
    adminDb().collection("exitOffboarding").where("requestId", "==", id).get(),
    adminDb().collection("resignationApprovals").where("requestId", "==", id).get(),
    adminDb().collection("assetAllocations").where("employeeId", "==", employeeId).get(),
    adminDb().collection("expenseClaims").where("employeeId", "==", employeeId).get(),
  ]);
  const owner = actor.employeeId === employeeId;
  const openAssets = allocations.docs.filter((doc) => allocationIsOpen(text(doc.data().status))).map((doc) => ({ id: doc.id, code: text(doc.data().assetCode), name: text(doc.data().assetName), status: text(doc.data().status) }));
  const unpaid = expenses.docs.filter((doc) => ["approved", "partially_approved", "payment_processing"].includes(text(doc.data().status)) && text(doc.data().paymentStatus) !== "paid");
  return {
    request: requestView(id, snap.data() ?? {}, day),
    tasks: tasks.docs.map((doc) => ({ id: doc.id, group: text(doc.data().group), title: text(doc.data().title), status: text(doc.data().status || "pending"), remarks: text(doc.data().remarks), completedBy: text(doc.data().completedBy) })),
    interview: interview.exists ? { date: text(interview.data()?.date), interviewerName: text(interview.data()?.interviewerName), status: text(interview.data()?.status || "scheduled"), notes: isHr(actor) ? text(interview.data()?.notes) : "", answers: isHr(actor) || owner ? interview.data()?.answers ?? [] : [] } : null,
    handover: handover.docs.map((doc) => ({ id: doc.id, title: text(doc.data().title), description: text(doc.data().description), assigneeName: text(doc.data().assigneeName), dueDate: text(doc.data().dueDate), status: text(doc.data().status || "pending"), remarks: text(doc.data().remarks) })),
    settlement: isHr(actor) && settlement.exists ? { status: text(settlement.data()?.status), lines: settlement.data()?.lines ?? [], gross: Number(settlement.data()?.gross ?? 0), deductions: Number(settlement.data()?.deductions ?? 0), net: Number(settlement.data()?.net ?? 0), paymentDate: text(settlement.data()?.paymentDate), reference: text(settlement.data()?.reference) } : settlement.exists && owner ? { status: text(settlement.data()?.status), net: Number(settlement.data()?.net ?? 0), paymentDate: text(settlement.data()?.paymentDate), reference: text(settlement.data()?.reference) } : null,
    documents: documents.docs.map((doc) => ({ id: doc.id, kind: text(doc.data().kind), code: text(doc.data().code), issuedOn: text(doc.data().issuedOn) })),
    access: access.docs.map((doc) => ({ id: doc.id, system: text(doc.data().system), status: text(doc.data().status || "pending"), remarks: text(doc.data().remarks) })),
    approvals: approvals.docs.map((doc) => ({ id: doc.id, action: text(doc.data().action), reason: text(doc.data().reason), actorName: text(doc.data().actorName), to: text(doc.data().to) })),
    openAssets,
    unpaidExpenses: unpaid.length,
    owner,
    questions: owner ? (await exitSettings()).questions : [],
    canDecide: ["submitted", "under_review"].includes(text(snap.data()?.status)) && canDecideExit({ actorEmployeeId: actor.employeeId, employeeId, actorIsHr: isHr(actor), stage: text(snap.data()?.approvalStage), currentApproverId: text(snap.data()?.currentApproverId) }),
    context: "Payroll has no loan, leave-encashment, or notice-recovery formula. Settlement amounts are only the lines HR enters. Open assets and unpaid expenses are shown for review and are not deducted automatically.",
  };
}

export async function decideResignation(actor: SessionUser, id: string, input: { action: string; reason: string; approvedLastWorkingDay: string }) {
  const snap = await loadRequest(id);
  const data = snap.data() ?? {};
  const stage = text(data.approvalStage);
  const own = Boolean(actor.employeeId) && actor.employeeId === text(data.employeeId);
  if (own || !canDecideExit({ actorEmployeeId: actor.employeeId, employeeId: text(data.employeeId), actorIsHr: isHr(actor), stage, currentApproverId: text(data.currentApproverId) })) {
    throw new ApiError(403, "You cannot decide this resignation.");
  }
  if (!["submitted", "under_review"].includes(text(data.status))) throw new ApiError(409, "This resignation is not awaiting a decision.");
  if ((input.action === "reject" || input.action === "return") && input.reason.trim().length < 2) throw new ApiError(400, "Add a reason for this decision.");
  let status = text(data.status);
  let nextStage = stage;
  let approverId = text(data.currentApproverId);
  const patch: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };
  if (input.action === "reject") {
    status = "rejected";
    nextStage = "decided";
    approverId = "";
  } else if (input.action === "return") {
    status = "returned_for_correction";
    nextStage = "";
    approverId = "";
  } else if (stage === "pending_manager") {
    status = "under_review";
    nextStage = "pending_hr";
    approverId = "";
  } else {
    const approved = input.approvedLastWorkingDay || text(data.proposedLastWorkingDay);
    if (approved !== text(data.proposedLastWorkingDay) && input.reason.trim().length < 2) throw new ApiError(400, "Explain why the last working day differs from the request.");
    const deadline = text(data.noticeDeadline);
    if (deadline && approved < deadline && input.reason.trim().length < 2) throw new ApiError(400, "An earlier last working day needs an authorized reason.");
    status = "approved";
    nextStage = "decided";
    approverId = "";
    patch.approvedLastWorkingDay = approved;
    patch.shortNotice = Boolean(deadline) && approved < deadline;
    patch.earlyRelease = Boolean(deadline) && approved < deadline;
    patch.earlyReleaseReason = patch.earlyRelease ? input.reason.trim() : "";
  }
  patch.status = status;
  patch.approvalStage = nextStage;
  patch.currentApproverId = approverId;
  await adminDb().runTransaction(async (tx) => {
    const fresh = await tx.get(snap.ref);
    if (text(fresh.data()?.status) !== text(data.status) || text(fresh.data()?.approvalStage) !== stage) throw new ApiError(409, "This resignation was already decided.");
    tx.update(snap.ref, patch);
    tx.set(adminDb().collection("resignationApprovals").doc(), { requestId: id, action: input.action, reason: input.reason.trim(), actorUid: actor.uid, actorName: actor.displayName, actorRole: actor.role, to: status, createdAt: FieldValue.serverTimestamp() });
  });
  await notifyUser(await userIdFor(text(data.employeeId)), { title: `Resignation ${input.action}`, body: `${text(data.code)} is now ${status.replaceAll("_", " ")}. Your login is unchanged.`, type: "exit", href: "/employee/exit", dedupeKey: `exit:${id}:${input.action}:${status}` });
  if (nextStage === "pending_hr") await notifyRoles(HR_ROLES, { title: "Resignation ready for HR", body: `${text(data.code)} was approved by the reporting manager.`, type: "exit", href: `/admin/exit/${id}`, dedupeKey: `exit:${id}:hr` });
  await record(actor, `exit.${input.action}`, "resignationRequests", id, `${input.action} on ${text(data.code)}.`, { status: text(data.status) }, { status });
  return { id, status };
}

export async function startNotice(actor: SessionUser, id: string) {
  requireHr(actor);
  const snap = await loadRequest(id);
  if (text(snap.data()?.status) !== "approved") throw new ApiError(409, "Approve the resignation before the notice period starts.");
  const day = await today();
  await snap.ref.update({ status: "notice_period", noticeStart: text(snap.data()?.submittedOn) || day, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "exit.notice", "resignationRequests", id, `Started notice for ${text(snap.data()?.code)}. The employee remains active.`);
  return { id, status: "notice_period" };
}

export async function adjustNotice(actor: SessionUser, id: string, input: { kind: string; approvedLastWorkingDay: string; reason: string; noticeDays: number | null }) {
  requireHr(actor);
  const snap = await loadRequest(id);
  if (!["approved", "notice_period"].includes(text(snap.data()?.status))) throw new ApiError(409, "Notice can be adjusted after approval.");
  const before = text(snap.data()?.approvedLastWorkingDay);
  await snap.ref.update({
    approvedLastWorkingDay: input.approvedLastWorkingDay, noticeDays: input.noticeDays ?? snap.data()?.noticeDays ?? null,
    earlyRelease: input.kind === "early_release" || input.kind === "waiver", earlyReleaseReason: input.reason, noticeAdjustment: input.kind, updatedAt: FieldValue.serverTimestamp(),
  });
  await notifyUser(await userIdFor(text(snap.data()?.employeeId)), { title: "Last working day changed", body: `${text(snap.data()?.code)} last working day is ${input.approvedLastWorkingDay}.`, type: "exit", href: "/employee/exit", dedupeKey: `exit:${id}:lwd:${input.approvedLastWorkingDay}` });
  await record(actor, "exit.notice.adjust", "resignationRequests", id, `${input.kind} for ${text(snap.data()?.code)}.`, { approvedLastWorkingDay: before }, { approvedLastWorkingDay: input.approvedLastWorkingDay, reason: input.reason });
  return { id };
}

export async function startClearance(actor: SessionUser, id: string) {
  requireHr(actor);
  const snap = await loadRequest(id);
  if (!["approved", "notice_period"].includes(text(snap.data()?.status))) throw new ApiError(409, "Clearance starts after the resignation is approved.");
  const existing = await adminDb().collection("exitClearanceTasks").where("requestId", "==", id).get();
  if (!existing.empty) return { id, created: 0 };
  const templates = await adminDb().collection("exitClearanceTemplates").get();
  const active = templates.docs.filter((doc) => text(doc.data().status) !== "inactive");
  if (active.length === 0) throw new ApiError(400, "Save a clearance template before assigning clearance.");
  let created = 0;
  for (const template of active) {
    const items = Array.isArray(template.data().items) ? template.data().items.map((item: unknown) => text(item)).filter(Boolean) : [];
    for (const title of items) {
      await adminDb().collection("exitClearanceTasks").add({ requestId: id, employeeId: text(snap.data()?.employeeId), group: text(template.data().name), title, status: "pending", remarks: "", createdAt: FieldValue.serverTimestamp() });
      created += 1;
    }
  }
  await snap.ref.update({ status: "clearance_pending", updatedAt: FieldValue.serverTimestamp() });
  await notifyRoles(HR_ROLES, { title: "Clearance assigned", body: `${text(snap.data()?.code)} has ${created} clearance items.`, type: "exit", href: `/admin/exit/${id}`, dedupeKey: `exit:${id}:clearance` });
  await record(actor, "exit.clearance.start", "exitClearanceTasks", id, `Assigned ${created} clearance items. None were marked complete.`);
  return { id, created };
}

export async function updateClearance(actor: SessionUser, taskId: string, input: { status: string; remarks: string }) {
  requireHr(actor);
  const snap = await adminDb().collection("exitClearanceTasks").doc(taskId).get();
  if (!snap.exists) throw new ApiError(404, "Clearance item was not found.");
  if (text(snap.data()?.employeeId) === actor.employeeId) throw new ApiError(403, "You cannot complete your own clearance item.");
  await snap.ref.update({ status: input.status, remarks: input.remarks, completedBy: actor.uid, completedAt: input.status === "completed" || input.status === "not_applicable" ? new Date().toISOString() : "", updatedAt: FieldValue.serverTimestamp() });
  const siblings = await adminDb().collection("exitClearanceTasks").where("requestId", "==", text(snap.data()?.requestId)).get();
  const statuses = siblings.docs.map((doc) => doc.id === taskId ? input.status : text(doc.data().status));
  const request = await loadRequest(text(snap.data()?.requestId));
  const next = clearanceComplete(statuses.map((status) => ({ status }))) ? "settlement_pending" : statuses.some((status) => status !== "pending") ? "clearance_in_progress" : "clearance_pending";
  await request.ref.update({ status: next, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "exit.clearance", "exitClearanceTasks", taskId, `Set a clearance item to ${input.status}.`, { status: text(snap.data()?.status) }, { status: input.status });
  return { id: taskId, requestStatus: next };
}

export async function returnAssignedAsset(actor: SessionUser, requestId: string, input: { allocationId: string; returnDate: string; condition: string; accessoriesReturned: string; damage: string; remarks: string }) {
  requireHr(actor);
  const request = await loadRequest(requestId);
  const allocation = await adminDb().collection("assetAllocations").doc(input.allocationId).get();
  if (!allocation.exists || text(allocation.data()?.employeeId) !== text(request.data()?.employeeId)) throw new ApiError(403, "That asset is not allocated to this employee.");
  const saved = await returnAsset(actor, input);
  await record(actor, "exit.asset.return", "assetReturns", saved.returnId, `Recorded an asset return during exit ${text(request.data()?.code)}.`);
  return saved;
}

export async function saveInterview(actor: SessionUser, id: string, input: { date: string; interviewerName: string; notes: string }) {
  requireHr(actor);
  await loadRequest(id);
  await adminDb().collection("exitInterviews").doc(id).set({ date: input.date, interviewerName: input.interviewerName, notes: input.notes, status: input.notes ? "completed" : "scheduled", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  const request = await loadRequest(id);
  await notifyUser(await userIdFor(text(request.data()?.employeeId)), { title: "Exit interview scheduled", body: `Your exit interview is on ${input.date}.`, type: "exit", href: "/employee/exit", dedupeKey: `exit:${id}:interview:${input.date}` });
  await record(actor, "exit.interview", "exitInterviews", id, "Saved the exit interview. Notes stay with HR.");
  return { id };
}

export async function saveInterviewAnswers(actor: SessionUser, id: string, answers: { question: string; answer: string }[]) {
  const snap = await loadRequest(id);
  if (!actor.employeeId || text(snap.data()?.employeeId) !== actor.employeeId) throw new ApiError(403, "You can answer only your own exit interview.");
  await adminDb().collection("exitInterviews").doc(id).set({ answers, employeeAnsweredAt: new Date().toISOString(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "exit.interview.answers", "exitInterviews", id, "Saved employee exit feedback.");
  return { id };
}

export async function saveHandover(actor: SessionUser, requestId: string, input: { title: string; description: string; assigneeName: string; dueDate: string }) {
  const snap = await loadRequest(requestId);
  const owner = actor.employeeId === text(snap.data()?.employeeId);
  if (!isHr(actor) && !owner) throw new ApiError(403, "You cannot add a handover item.");
  rejectSecrets(`${input.title} ${input.description}`);
  const ref = adminDb().collection("handoverTasks").doc();
  await ref.set({ requestId, employeeId: text(snap.data()?.employeeId), ...input, status: "pending", remarks: "", createdBy: actor.uid, createdAt: FieldValue.serverTimestamp() });
  await record(actor, "exit.handover", "handoverTasks", ref.id, `Added handover item ${input.title}.`);
  return { id: ref.id };
}

export async function updateHandover(actor: SessionUser, id: string, input: { status: string; remarks: string }) {
  const snap = await adminDb().collection("handoverTasks").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Handover item was not found.");
  const owner = actor.employeeId === text(snap.data()?.employeeId);
  if (!isHr(actor) && !owner) throw new ApiError(403, "You cannot update this handover item.");
  rejectSecrets(input.remarks);
  await snap.ref.update({ status: input.status, remarks: input.remarks, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "exit.handover.update", "handoverTasks", id, `Set handover item to ${input.status}.`);
  return { id };
}

export async function saveSettlement(actor: SessionUser, id: string, input: { lines: { kind: string; label: string; amount: number }[]; remarks: string }) {
  requireHr(actor);
  const request = await loadRequest(id);
  if (!["clearance_pending", "clearance_in_progress", "settlement_pending", "notice_period", "approved"].includes(text(request.data()?.status))) throw new ApiError(409, "Settlement can be prepared after approval.");
  const totals = settlementTotals(input.lines.map((line) => ({ kind: line.kind, amount: money(line.amount) })));
  const ref = adminDb().collection("finalSettlements").doc(id);
  const current = await ref.get();
  if (text(current.data()?.status) === "paid") throw new ApiError(409, "A paid settlement cannot be edited.");
  await ref.set({ requestId: id, employeeId: text(request.data()?.employeeId), lines: input.lines.map((line) => ({ ...line, amount: money(line.amount) })), ...totals, remarks: input.remarks, status: "prepared", preparedBy: actor.uid, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await request.ref.update({ status: "settlement_pending", updatedAt: FieldValue.serverTimestamp() });
  await notifyRoles(HR_ROLES, { title: "Settlement prepared", body: `${text(request.data()?.code)} net ${totals.net}.`, type: "exit", href: `/admin/exit/${id}`, dedupeKey: `exit:${id}:settlement:prepared` });
  await record(actor, "exit.settlement", "finalSettlements", id, `Prepared settlement for ${text(request.data()?.code)}. Payroll records were not changed.`, null, totals);
  return { id, ...totals };
}

export async function approveSettlement(actor: SessionUser, id: string) {
  requireHr(actor);
  const ref = adminDb().collection("finalSettlements").doc(id);
  const snap = await ref.get();
  if (!snap.exists || text(snap.data()?.status) !== "prepared") throw new ApiError(409, "Prepare the settlement before approval.");
  if (text(snap.data()?.preparedBy) === actor.uid) throw new ApiError(403, "The person who prepared the settlement cannot approve it.");
  await ref.update({ status: "approved", approvedBy: actor.uid, updatedAt: FieldValue.serverTimestamp() });
  await notifyUser(await userIdFor(text(snap.data()?.employeeId)), { title: "Settlement approved", body: "Your full and final settlement was approved.", type: "exit", href: "/employee/exit", dedupeKey: `exit:${id}:settlement:approved` });
  await record(actor, "exit.settlement.approve", "finalSettlements", id, "Approved the settlement. No salary record was changed.");
  return { id, status: "approved" };
}

export async function paySettlement(actor: SessionUser, id: string, input: { paymentDate: string; reference: string }) {
  requireHr(actor);
  const ref = adminDb().collection("finalSettlements").doc(id);
  const snap = await ref.get();
  if (text(snap.data()?.status) !== "approved") throw new ApiError(409, "Approve the settlement before recording payment.");
  if (text(snap.data()?.reference)) throw new ApiError(409, "A payment reference is already recorded.");
  await ref.update({ status: "paid", paymentDate: input.paymentDate, reference: input.reference.trim(), paidBy: actor.uid, updatedAt: FieldValue.serverTimestamp() });
  await notifyUser(await userIdFor(text(snap.data()?.employeeId)), { title: "Settlement payment recorded", body: `Reference ${input.reference}. This record does not move money.`, type: "exit", href: "/employee/exit", dedupeKey: `exit:${id}:settlement:paid` });
  await record(actor, "exit.settlement.pay", "finalSettlements", id, `Recorded settlement reference ${input.reference}. No bank transfer was made.`);
  return { id, status: "paid" };
}

function documentAllowed(kind: string, request: FirebaseFirestore.DocumentData, settlementStatus: string, openAssets: number, exception: string) {
  const status = text(request.status);
  if (kind === "acknowledgment") return status !== "draft";
  if (kind === "acceptance") return ["approved", "notice_period", "clearance_pending", "clearance_in_progress", "settlement_pending", "exit_completed"].includes(status);
  if (kind === "notice") return ["notice_period", "clearance_pending", "clearance_in_progress", "settlement_pending", "exit_completed"].includes(status);
  if (kind === "early_release") return request.earlyRelease === true;
  if (kind === "settlement") return settlementStatus === "approved" || settlementStatus === "paid";
  if (kind === "asset_clearance") return openAssets === 0;
  if (kind === "relieving" || kind === "experience") return status === "exit_completed" || exception.trim().length >= 2;
  return false;
}

export async function issueDocument(actor: SessionUser, id: string, input: { kind: string; exceptionReason: string }) {
  requireHr(actor);
  const request = await loadRequest(id);
  const [settlement, allocations] = await Promise.all([
    adminDb().collection("finalSettlements").doc(id).get(),
    adminDb().collection("assetAllocations").where("employeeId", "==", text(request.data()?.employeeId)).get(),
  ]);
  const openAssets = allocations.docs.filter((doc) => allocationIsOpen(text(doc.data().status))).length;
  if (!documentAllowed(input.kind, request.data() ?? {}, text(settlement.data()?.status), openAssets, input.exceptionReason)) throw new ApiError(409, "This document cannot be issued for the current exit state.");
  const existing = await adminDb().collection("exitDocuments").where("requestId", "==", id).get();
  const prior = existing.docs.find((doc) => text(doc.data().kind) === input.kind);
  if (prior) return { id: prior.id, code: text(prior.data()?.code), already: true };
  const settings = await getSettings();
  const ref = adminDb().collection("exitDocuments").doc();
  const payload = {
    requestId: id, kind: input.kind, code: await nextCode("exitDocument", "EXT"), employeeName: text(request.data()?.employeeName), employeeCode: text(request.data()?.employeeCode),
    departmentName: text(request.data()?.departmentName), designationName: text(request.data()?.designationName), joiningDate: text(request.data()?.joiningDate),
    submittedOn: text(request.data()?.submittedOn), lastWorkingDay: text(request.data()?.actualLastWorkingDay) || text(request.data()?.approvedLastWorkingDay) || text(request.data()?.proposedLastWorkingDay),
    companyName: settings.companyName, exceptionReason: input.exceptionReason.trim(), issuedOn: await today(), issuedBy: actor.uid, createdAt: FieldValue.serverTimestamp(),
  };
  await ref.set(payload);
  await record(actor, "exit.document", "exitDocuments", ref.id, `Issued ${input.kind} ${payload.code}.`);
  return { id: ref.id, code: payload.code, already: false };
}

export async function documentPdf(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("exitDocuments").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Exit document was not found.");
  const request = await loadRequest(text(snap.data()?.requestId));
  if (!canRead(actor, request.data() ?? {})) throw new ApiError(403, "You cannot open this document.");
  const data = snap.data() ?? {};
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setFontSize(16);
  doc.text(text(data.companyName) || "Company", 40, 56);
  doc.setFontSize(13);
  doc.text(text(data.kind).replaceAll("_", " "), 40, 84);
  doc.setFontSize(11);
  const lines = [
    `Document: ${text(data.code)}`,
    `Employee: ${text(data.employeeName)}`,
    `Employee ID: ${text(data.employeeCode) || "—"}`,
    `Department: ${text(data.departmentName) || "—"}`,
    `Designation: ${text(data.designationName) || "—"}`,
    `Date of joining: ${text(data.joiningDate) || "—"}`,
    `Resignation date: ${text(data.submittedOn) || "—"}`,
    `Last working day: ${text(data.lastWorkingDay) || "—"}`,
    `Issued: ${text(data.issuedOn)}`,
    data.exceptionReason ? `Authorized exception: ${text(data.exceptionReason)}` : "",
    "This PDF uses the details stored when the document was issued.",
  ].filter(Boolean);
  lines.forEach((line, index) => doc.text(line, 40, 120 + index * 18));
  return { filename: `${text(data.code)}.pdf`, buffer: Buffer.from(doc.output("arraybuffer")) };
}

export async function addOffboarding(actor: SessionUser, requestId: string, input: { system: string; remarks: string }) {
  requireHr(actor);
  await loadRequest(requestId);
  const ref = adminDb().collection("exitOffboarding").doc();
  await ref.set({ requestId, system: input.system, remarks: input.remarks, status: "pending", createdAt: FieldValue.serverTimestamp() });
  await record(actor, "exit.access", "exitOffboarding", ref.id, `Added access item ${input.system}. Access was not revoked.`);
  return { id: ref.id };
}

export async function updateOffboarding(actor: SessionUser, id: string, input: { status: string; remarks: string }) {
  requireHr(actor);
  const snap = await adminDb().collection("exitOffboarding").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Access item was not found.");
  await snap.ref.update({ status: input.status, remarks: input.remarks, recordedBy: actor.uid, recordedAt: new Date().toISOString() });
  await record(actor, "exit.access.update", "exitOffboarding", id, `Recorded access ${input.status}. The login was not disabled by this action.`);
  return { id, status: input.status };
}

export async function completeExit(actor: SessionUser, id: string, input: { actualLastWorkingDay: string; assetException: string }) {
  requireHr(actor);
  const snap = await loadRequest(id);
  if (text(snap.data()?.status) === "exit_completed") return { id, status: "exit_completed" };
  const tasks = await adminDb().collection("exitClearanceTasks").where("requestId", "==", id).get();
  if (!clearanceComplete(tasks.docs.map((doc) => ({ status: text(doc.data().status) })))) throw new ApiError(409, "Finish every clearance item before completing the exit.");
  const allocations = await adminDb().collection("assetAllocations").where("employeeId", "==", text(snap.data()?.employeeId)).get();
  const open = allocations.docs.filter((doc) => allocationIsOpen(text(doc.data().status))).length;
  if (open > 0 && input.assetException.trim().length < 2) throw new ApiError(409, "Open assets remain. Return them or record an authorized exception.");
  const settlement = await adminDb().collection("finalSettlements").doc(id).get();
  if (settlement.exists && !["approved", "paid"].includes(text(settlement.data()?.status))) throw new ApiError(409, "Approve the prepared settlement before completing the exit.");
  await updateEmployee(actor, text(snap.data()?.employeeId), { status: "terminated" });
  await snap.ref.update({ status: "exit_completed", actualLastWorkingDay: input.actualLastWorkingDay, assetException: input.assetException.trim(), completedAt: new Date().toISOString(), updatedAt: FieldValue.serverTimestamp() });
  await notifyUser(await userIdFor(text(snap.data()?.employeeId)), { title: "Exit completed", body: `${text(snap.data()?.code)} is complete. Historical records remain.`, type: "exit", href: "/employee/exit", dedupeKey: `exit:${id}:completed` });
  await record(actor, "exit.complete", "resignationRequests", id, `Completed ${text(snap.data()?.code)} and set employment status to terminated.`);
  return { id, status: "exit_completed" };
}

export async function requestWithdrawal(actor: SessionUser, id: string, reason: string) {
  const snap = await loadRequest(id);
  if (!actor.employeeId || text(snap.data()?.employeeId) !== actor.employeeId) throw new ApiError(403, "You can withdraw only your own resignation.");
  if (!["submitted", "under_review", "returned_for_correction", "approved", "notice_period"].includes(text(snap.data()?.status))) throw new ApiError(409, "This resignation can no longer be withdrawn.");
  if (text(snap.data()?.withdrawalStatus) === "requested") return { id, status: "requested" };
  await snap.ref.update({ withdrawalStatus: "requested", withdrawalReason: reason, updatedAt: FieldValue.serverTimestamp() });
  await notifyRoles(HR_ROLES, { title: "Resignation withdrawal requested", body: `${text(snap.data()?.code)} has a withdrawal request.`, type: "exit", href: `/admin/exit/${id}`, dedupeKey: `exit:${id}:withdraw` });
  await record(actor, "exit.withdraw.request", "resignationRequests", id, "Requested resignation withdrawal. The original request was kept.");
  return { id, status: "requested" };
}

export async function decideWithdrawal(actor: SessionUser, id: string, input: { action: string; reason: string }) {
  requireHr(actor);
  const snap = await loadRequest(id);
  if (text(snap.data()?.employeeId) === actor.employeeId) throw new ApiError(403, "You cannot decide your own withdrawal.");
  if (text(snap.data()?.withdrawalStatus) !== "requested") throw new ApiError(409, "There is no withdrawal waiting for review.");
  const status = input.action === "accept" ? "withdrawn" : text(snap.data()?.status);
  await snap.ref.update({ status, withdrawalStatus: input.action === "accept" ? "accepted" : "rejected", withdrawalDecision: input.reason, approvalStage: input.action === "accept" ? "decided" : text(snap.data()?.approvalStage), currentApproverId: "", updatedAt: FieldValue.serverTimestamp() });
  await notifyUser(await userIdFor(text(snap.data()?.employeeId)), { title: "Withdrawal reviewed", body: `The withdrawal was ${input.action}ed.`, type: "exit", href: "/employee/exit", dedupeKey: `exit:${id}:withdraw:${input.action}` });
  await record(actor, "exit.withdraw.decide", "resignationRequests", id, `${input.action} withdrawal for ${text(snap.data()?.code)}.`, { status: text(snap.data()?.status) }, { status });
  return { id, status };
}

export async function uploadResignationFile(actor: SessionUser, id: string, file: { buffer: Buffer; contentType: string; name: string }) {
  const snap = await loadRequest(id);
  if (!actor.employeeId || text(snap.data()?.employeeId) !== actor.employeeId) throw new ApiError(403, "You can attach a file only to your own resignation.");
  if (!EDITABLE.has(text(snap.data()?.status))) throw new ApiError(409, "Attachments can be changed only while the resignation is editable.");
  const detected = assertDocument(file.buffer, file.contentType);
  const path = `exit/${id}/${randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 80) || "file"}`;
  await uploadPrivate(path, file.buffer, detected);
  const ref = adminDb().collection("exitFiles").doc();
  await ref.set({ requestId: id, employeeId: actor.employeeId, path, name: file.name.slice(0, 160), contentType: detected, createdAt: FieldValue.serverTimestamp() });
  await record(actor, "exit.file", "exitFiles", ref.id, "Uploaded a resignation attachment.");
  return { id: ref.id };
}

export async function openExitFile(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("exitFiles").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "File was not found.");
  const request = await loadRequest(text(snap.data()?.requestId));
  if (!canRead(actor, request.data() ?? {})) throw new ApiError(403, "You cannot open this file.");
  return { url: await signedReadUrl(text(snap.data()?.path)) };
}

type ExitFilters = { from?: string; to?: string; departmentId?: string; designationId?: string; employeeId?: string; status?: string; notice?: string; clearance?: string; settlement?: string };

function applyExitFilters<T extends { createdOn: string; departmentId: string; designationId: string; employeeId: string; status: string; shortNotice: boolean; noticeDays: number | null; noticeRemaining: number | null; approvedLastWorkingDay: string }>(rows: T[], filters: ExitFilters) {
  return rows.filter((item) => {
    if (filters.from && item.createdOn < filters.from) return false;
    if (filters.to && item.createdOn > filters.to) return false;
    if (filters.departmentId && item.departmentId !== filters.departmentId) return false;
    if (filters.designationId && item.designationId !== filters.designationId) return false;
    if (filters.employeeId && item.employeeId !== filters.employeeId) return false;
    if (filters.status && item.status !== filters.status) return false;
    if (filters.notice === "short" && !item.shortNotice) return false;
    if (filters.notice === "serving" && item.status !== "notice_period") return false;
    if (filters.notice === "unset" && item.noticeDays !== null) return false;
    if (filters.notice === "complete" && !(item.approvedLastWorkingDay && item.noticeRemaining === 0)) return false;
    if (filters.clearance === "pending" && item.status !== "clearance_pending") return false;
    if (filters.clearance === "in_progress" && item.status !== "clearance_in_progress") return false;
    if (filters.settlement === "pending" && item.status !== "settlement_pending") return false;
    return true;
  });
}

export async function exitSummary(actor: SessionUser, filters: ExitFilters = {}) {
  requireHr(actor);
  const day = await today();
  const rows = applyExitFilters((await adminDb().collection("resignationRequests").get()).docs.map((doc) => requestView(doc.id, doc.data(), day)), filters);
  const ids = new Set(rows.map((item) => item.id));
  const tasks = await adminDb().collection("exitClearanceTasks").get();
  const interviews = await adminDb().collection("exitInterviews").get();
  const settlements = await adminDb().collection("finalSettlements").get();
  const taskRows = tasks.docs.filter((doc) => ids.has(text(doc.data().requestId)));
  const interviewRows = interviews.docs.filter((doc) => ids.has(doc.id));
  const settlementRows = settlements.docs.filter((doc) => ids.has(doc.id));
  const noticeSamples = rows.map((item) => item.noticeDays).filter((item): item is number => item !== null);
  const processing = rows
    .filter((item) => item.status === "exit_completed" && item.submittedOn && item.actualLastWorkingDay)
    .map((item) => daysBetween(item.submittedOn, item.actualLastWorkingDay))
    .filter((item): item is number => item !== null);
  const upcomingItems = rows.filter((item) => item.approvedLastWorkingDay && item.approvedLastWorkingDay >= day && item.status !== "exit_completed" && item.status !== "withdrawn" && item.status !== "rejected");
  const months = new Map<string, number>();
  const departments = new Map<string, number>();
  const designations = new Map<string, number>();
  const reasons = new Map<string, number>();
  for (const row of rows) {
    const month = (row.submittedOn || row.createdOn).slice(0, 7) || "Unknown";
    months.set(month, (months.get(month) ?? 0) + 1);
    departments.set(row.departmentName || "No department", (departments.get(row.departmentName || "No department") ?? 0) + 1);
    designations.set(row.designationName || "No designation", (designations.get(row.designationName || "No designation") ?? 0) + 1);
    reasons.set(row.reasonName || "No reason", (reasons.get(row.reasonName || "No reason") ?? 0) + 1);
  }
  const clearance = new Map<string, number>();
  for (const task of taskRows) clearance.set(text(task.data().status || "pending"), (clearance.get(text(task.data().status || "pending")) ?? 0) + 1);
  return {
    total: rows.length,
    pending: rows.filter((item) => item.status === "submitted" || item.status === "returned_for_correction").length,
    underReview: rows.filter((item) => item.status === "under_review").length,
    approved: rows.filter((item) => item.status === "approved").length,
    rejected: rows.filter((item) => item.status === "rejected").length,
    servingNotice: rows.filter((item) => item.status === "notice_period").length,
    upcoming: rows.filter((item) => item.approvedLastWorkingDay && item.approvedLastWorkingDay >= day && item.status !== "exit_completed" && item.status !== "withdrawn" && item.status !== "rejected").length,
    clearancePending: rows.filter((item) => item.status === "clearance_pending" || item.status === "clearance_in_progress").length,
    interviewsPending: interviewRows.filter((doc) => text(doc.data().status) !== "completed").length,
    settlementPending: settlementRows.filter((doc) => text(doc.data().status) !== "paid").length,
    completed: rows.filter((item) => item.status === "exit_completed").length,
    averageNoticeDays: noticeSamples.length ? Math.round(noticeSamples.reduce((sum, item) => sum + item, 0) / noticeSamples.length) : null,
    averageProcessingDays: processing.length ? Math.round(processing.reduce((sum, item) => sum + item, 0) / processing.length) : null,
    upcomingItems: upcomingItems.map((item) => ({ id: item.id, code: item.code, employeeName: item.employeeName, approvedLastWorkingDay: item.approvedLastWorkingDay })),
    months: [...months.entries()].map(([name, count]) => ({ name, count })),
    departments: [...departments.entries()].map(([name, count]) => ({ name, count })),
    designations: [...designations.entries()].map(([name, count]) => ({ name, count })),
    reasons: [...reasons.entries()].map(([name, count]) => ({ name, count })),
    clearance: [...clearance.entries()].map(([name, count]) => ({ name, count })),
  };
}

export async function exitReport(actor: SessionUser, format: string, filters: ExitFilters = {}) {
  requireHr(actor);
  const summary = await exitSummary(actor, filters);
  const day = await today();
  const rows = applyExitFilters((await adminDb().collection("resignationRequests").get()).docs.map((doc) => requestView(doc.id, doc.data(), day)), filters);
  if (format === "csv") {
    const header = ["Code", "Employee", "Department", "Designation", "Status", "Proposed", "Approved", "NoticeDays"].map(csvCell).join(",");
    const lines = rows.map((item) => [item.code, item.employeeName, item.departmentName, item.designationName, item.status, item.proposedLastWorkingDay, item.approvedLastWorkingDay, item.noticeDays ?? ""].map(csvCell).join(","));
    return { csv: `\uFEFF${[header, ...lines].join("\n")}` };
  }
  return { ...summary, rows };
}

export async function sendExitReminders(actor: SessionUser) {
  requireHr(actor);
  const settings = await exitSettings();
  if (settings.reminderDays === null) throw new ApiError(400, "Save a reminder window before sending exit reminders.");
  const day = await today();
  const rows = (await adminDb().collection("resignationRequests").get()).docs.map((doc) => requestView(doc.id, doc.data(), day));
  let sent = 0;
  for (const row of rows) {
    if (row.status !== "notice_period" || row.noticeRemaining === null) continue;
    if (row.noticeRemaining <= settings.reminderDays) {
      await notifyUser(await userIdFor(row.employeeId), { title: "Notice period nearing completion", body: `${row.code} has ${row.noticeRemaining} days remaining.`, type: "exit", href: "/employee/exit", dedupeKey: `exit:${row.id}:notice:${row.approvedLastWorkingDay}` });
      sent += 1;
    }
  }
  await record(actor, "exit.reminders", "resignationRequests", "reminders", `Checked notice reminders for ${sent} resignations.`);
  return { sent };
}
