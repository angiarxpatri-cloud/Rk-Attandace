import "server-only";
import { createHash, randomUUID } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { HR_ROLES, type SessionUser } from "@/types";
import { csvCell } from "@/lib/assets";
import { allocationIsOpen } from "@/lib/assets";
import {
  PAUSE_STATUSES, STANDARD_TICKET_CATEGORIES, TERMINAL_STATUSES, averageMinutes, canTransition, deadlineFrom, isApproaching, slaClock,
} from "@/lib/helpdesk";
import { addDays, companyToday } from "@/lib/time";
import { adminDb } from "@/lib/firebase/admin";
import { audit } from "@/lib/server/audit";
import { ApiError } from "@/lib/server/http";
import { iso } from "@/lib/server/mappers";
import { notifyRoles, notifyUser } from "@/lib/server/notify";
import { holidayOn, mapHoliday } from "@/lib/server/policies";
import { rateLimit } from "@/lib/server/rate-limit";
import { getSettings } from "@/lib/server/settings";
import { saveMaintenance } from "@/lib/server/assets";
import { assertDocument, signedReadUrl, uploadPrivate } from "@/lib/server/storage";

const HR = new Set(HR_ROLES);

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function isHr(actor: SessionUser) {
  return HR.has(actor.role);
}

function requireHr(actor: SessionUser) {
  if (!isHr(actor)) throw new ApiError(403, "Only HR can manage helpdesk records.");
}

async function record(actor: SessionUser, action: string, entity: string, entityId: string, summary: string) {
  await adminDb().collection("helpdeskActivities").add({
    summary, action, entity, entityId, actorUid: actor.uid, actorName: actor.displayName, createdAt: FieldValue.serverTimestamp(),
  }).catch(() => undefined);
  await audit(actor, { action, entity, entityId, summary, module: "helpdesk" }).catch(() => undefined);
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

async function zone() {
  const settings = await getSettings();
  return settings.timezone || "Asia/Kolkata";
}

async function userIdFor(employeeId: string) {
  if (!employeeId) return "";
  const snap = await adminDb().collection("users").where("employeeId", "==", employeeId).limit(1).get();
  return snap.docs[0]?.id ?? "";
}

function categoryView(id: string, data: FirebaseFirestore.DocumentData) {
  const subcategories = Array.isArray(data.subcategories) ? data.subcategories.map((item) => text(item)).filter(Boolean) : [];
  return { id, name: text(data.name), group: text(data.group), description: text(data.description), subcategories, defaultTeamId: text(data.defaultTeamId), status: text(data.status || "active"), createdAt: iso(data.createdAt) };
}

export async function listCategories(activeOnly = false) {
  const snap = await adminDb().collection("supportCategories").get();
  let items = snap.docs.map((doc) => categoryView(doc.id, doc.data()));
  if (activeOnly) items = items.filter((item) => item.status === "active");
  return { items: items.sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function saveCategory(actor: SessionUser, id: string | null, input: { name: string; group: string; description: string; subcategories: string[]; defaultTeamId: string; status: string }) {
  requireHr(actor);
  const nameLower = input.name.trim().toLowerCase();
  const dup = await adminDb().collection("supportCategories").where("nameLower", "==", nameLower).get();
  if (dup.docs.some((doc) => doc.id !== id)) throw new ApiError(409, "A category with this name already exists.");
  if (input.defaultTeamId) {
    const team = await adminDb().collection("supportTeams").doc(input.defaultTeamId).get();
    if (!team.exists || text(team.data()?.status) !== "active") throw new ApiError(400, "Choose an active support team.");
  }
  const ref = id ? adminDb().collection("supportCategories").doc(id) : adminDb().collection("supportCategories").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Category was not found.");
  await ref.set({
    ...input, name: input.name.trim(), nameLower, subcategories: [...new Set(input.subcategories.map((item) => item.trim()).filter(Boolean))],
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, "helpdesk.category", "supportCategories", ref.id, `${id ? "Updated" : "Added"} category ${input.name}.`);
  return categoryView(ref.id, (await ref.get()).data() ?? {});
}

export async function addStandardCategories(actor: SessionUser) {
  requireHr(actor);
  const existing = await adminDb().collection("supportCategories").get();
  const names = new Set(existing.docs.map((doc) => text(doc.data().nameLower)));
  let added = 0;
  for (const item of STANDARD_TICKET_CATEGORIES) {
    const nameLower = item.name.toLowerCase();
    if (names.has(nameLower)) continue;
    await adminDb().collection("supportCategories").add({
      name: item.name, nameLower, group: item.group, description: "", subcategories: [...item.subcategories], defaultTeamId: "", status: "active", createdAt: FieldValue.serverTimestamp(),
    });
    added += 1;
  }
  await record(actor, "helpdesk.category.defaults", "supportCategories", "defaults", `Added ${added} standard helpdesk categories.`);
  return listCategories();
}

async function holidaySet(departmentId: string, from: string) {
  const snap = await adminDb().collection("holidays").get();
  const rules = snap.docs.map((doc) => mapHoliday(doc.id, doc.data()));
  const dates: string[] = [];
  for (let index = 0; index < 400; index += 1) {
    const date = addDays(from, index);
    if (holidayOn(rules, departmentId, date)) dates.push(date);
  }
  return dates;
}

async function deadlinesFor(priority: string, departmentId: string, start: Date) {
  const policies = await adminDb().collection("supportSlaPolicies").where("priority", "==", priority).get();
  const policy = policies.docs.find((doc) => text(doc.data().status || "active") === "active");
  if (!policy) return { firstResponseDeadline: null, resolutionDeadline: null, pauseOnPending: false, policyId: "" };
  const data = policy.data();
  const timeZone = await zone();
  const holidays = data.excludeHolidays === true ? await holidaySet(departmentId, companyToday(timeZone, start)) : [];
  const shared = {
    mode: text(data.mode) === "business" ? "business" as const : "clock" as const,
    timeZone, workStart: text(data.workStart), workEnd: text(data.workEnd),
    workingDays: Array.isArray(data.workingDays) ? data.workingDays.map(Number) : [],
    holidays, excludeHolidays: data.excludeHolidays === true,
  };
  const first = deadlineFrom(start, { ...shared, minutes: Number(data.firstResponseMinutes) });
  const resolution = deadlineFrom(start, { ...shared, minutes: Number(data.resolutionMinutes) });
  return { firstResponseDeadline: first?.toISOString() ?? null, resolutionDeadline: resolution?.toISOString() ?? null, pauseOnPending: data.pauseOnPending === true, policyId: policy.id };
}

function ticketBase(id: string, data: FirebaseFirestore.DocumentData, now: Date, approachMinutes: number | null) {
  const clock = slaClock(now, text(data.resolutionDeadline) || null, Number(data.pausedMs ?? 0), text(data.pauseStartedAt) || null);
  return {
    id, code: text(data.code), subject: text(data.subject), description: text(data.description),
    requesterId: text(data.requesterId), requesterName: text(data.requesterName), requesterUserId: text(data.requesterUserId),
    departmentId: text(data.departmentId), departmentName: text(data.departmentName),
    categoryId: text(data.categoryId), categoryName: text(data.categoryName), subcategory: text(data.subcategory),
    priority: text(data.priority), status: text(data.status || "new"),
    assigneeEmployeeId: text(data.assigneeEmployeeId), assigneeName: text(data.assigneeName), assigneeUserId: text(data.assigneeUserId),
    teamId: text(data.teamId), teamName: text(data.teamName),
    assetId: text(data.assetId), assetCode: text(data.assetCode), assetName: text(data.assetName),
    firstResponseDeadline: text(data.firstResponseDeadline), resolutionDeadline: text(data.resolutionDeadline),
    firstRespondedAt: text(data.firstRespondedAt), resolvedAt: text(data.resolvedAt), closedAt: text(data.closedAt),
    resolution: text(data.resolution), slaState: clock.state, remainingMs: clock.remainingMs, effectiveDeadline: clock.effectiveDeadline,
    approaching: isApproaching(clock.remainingMs, approachMinutes),
    escalationLevel: Number(data.escalationLevel ?? 0), createdOn: text(data.createdOn), createdAt: iso(data.createdAt),
  };
}

async function approachMinutes() {
  const snap = await adminDb().collection("helpdeskSettings").doc("current").get();
  const value = snap.data()?.approachMinutes;
  return Number.isInteger(value) && Number(value) > 0 ? Number(value) : null;
}

async function allowReopen() {
  const snap = await adminDb().collection("helpdeskSettings").doc("current").get();
  return snap.data()?.allowReopen === true;
}

export async function listTickets(actor: SessionUser, filters: { q?: string; status?: string; priority?: string; categoryId?: string; departmentId?: string; requesterId?: string; assigneeId?: string; from?: string; to?: string; mine?: boolean; page?: number; sort?: string }) {
  requireHr(actor);
  const snap = await adminDb().collection("supportTickets").get();
  const now = new Date();
  const window = await approachMinutes();
  let items = snap.docs.map((doc) => ticketBase(doc.id, doc.data(), now, window));
  if (filters.mine) items = items.filter((item) => item.assigneeUserId === actor.uid || (actor.employeeId && item.assigneeEmployeeId === actor.employeeId));
  if (filters.status) items = items.filter((item) => item.status === filters.status);
  if (filters.priority) items = items.filter((item) => item.priority === filters.priority);
  if (filters.categoryId) items = items.filter((item) => item.categoryId === filters.categoryId);
  if (filters.departmentId) items = items.filter((item) => item.departmentId === filters.departmentId);
  if (filters.requesterId) items = items.filter((item) => item.requesterId === filters.requesterId);
  if (filters.assigneeId) items = items.filter((item) => item.assigneeEmployeeId === filters.assigneeId || item.assigneeUserId === filters.assigneeId);
  if (filters.from) items = items.filter((item) => item.createdOn >= filters.from!);
  if (filters.to) items = items.filter((item) => item.createdOn <= filters.to!);
  const needle = (filters.q || "").trim().toLowerCase();
  if (needle) items = items.filter((item) => `${item.code} ${item.subject} ${item.requesterName} ${item.assigneeName}`.toLowerCase().includes(needle));
  const rank = { critical: 0, high: 1, medium: 2, low: 3 };
  items.sort((a, b) => {
    if (filters.sort === "priority") return (rank[a.priority as keyof typeof rank] ?? 9) - (rank[b.priority as keyof typeof rank] ?? 9);
    if (filters.sort === "status") return a.status.localeCompare(b.status);
    return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  });
  const page = Math.max(0, filters.page ?? 0);
  return { items: items.slice(page * 25, page * 25 + 25), total: items.length, page, pageSize: 25 };
}

export async function myTickets(actor: SessionUser) {
  if (!actor.employeeId) throw new ApiError(404, "No employee profile is linked to this login.");
  const snap = await adminDb().collection("supportTickets").where("requesterId", "==", actor.employeeId).get();
  const now = new Date();
  const window = await approachMinutes();
  const items = snap.docs.map((doc) => ticketBase(doc.id, doc.data(), now, window)).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  return { items };
}

async function loadTicket(id: string) {
  const snap = await adminDb().collection("supportTickets").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Ticket was not found.");
  return snap;
}

export async function getTicket(actor: SessionUser, id: string) {
  const snap = await loadTicket(id);
  const owner = actor.employeeId && text(snap.data()?.requesterId) === actor.employeeId;
  if (!isHr(actor) && !owner) throw new ApiError(403, "You can open only your own tickets.");
  const [comments, files, history, assignments, escalations] = await Promise.all([
    adminDb().collection("ticketComments").where("ticketId", "==", id).get(),
    adminDb().collection("ticketAttachments").where("ticketId", "==", id).get(),
    adminDb().collection("ticketStatusHistory").where("ticketId", "==", id).get(),
    adminDb().collection("ticketAssignments").where("ticketId", "==", id).get(),
    adminDb().collection("ticketEscalations").where("ticketId", "==", id).get(),
  ]);
  const now = new Date();
  const window = await approachMinutes();
  const audience = isHr(actor) ? "staff" : "employee";
  const commentRows = comments.docs.map((doc) => ({
    id: doc.id, body: text(doc.data().body), visibility: text(doc.data().visibility || "public"), authorName: text(doc.data().authorName), authorUid: text(doc.data().authorUid), createdAt: iso(doc.data().createdAt),
  })).filter((row) => audience === "staff" || row.visibility === "public").sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
  const fileRows = files.docs.map((doc) => ({
    id: doc.id, name: text(doc.data().name), visibility: text(doc.data().visibility || "public"), createdAt: iso(doc.data().createdAt),
  })).filter((row) => audience === "staff" || row.visibility === "public");
  const feedback = await adminDb().collection("ticketFeedback").doc(id).get();
  return {
    ticket: ticketBase(id, snap.data() ?? {}, now, window),
    comments: commentRows,
    files: fileRows,
    history: history.docs.map((doc) => ({ id: doc.id, from: text(doc.data().from), to: text(doc.data().to), reason: text(doc.data().reason), actorName: text(doc.data().actorName), createdAt: iso(doc.data().createdAt) })).sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? "")),
    assignments: audience === "staff" ? assignments.docs.map((doc) => ({ id: doc.id, assigneeName: text(doc.data().assigneeName), teamName: text(doc.data().teamName), reason: text(doc.data().reason), actorName: text(doc.data().actorName), createdAt: iso(doc.data().createdAt) })) : [],
    escalations: audience === "staff" ? escalations.docs.map((doc) => ({ id: doc.id, kind: text(doc.data().kind), level: Number(doc.data().level ?? 0), createdAt: iso(doc.data().createdAt) })) : [],
    feedback: feedback.exists ? { rating: Number(feedback.data()?.rating ?? 0), comments: text(feedback.data()?.comments), createdAt: iso(feedback.data()?.createdAt) } : null,
  };
}

async function assertAsset(actor: SessionUser, assetId: string, requesterId: string) {
  if (!assetId) return { assetCode: "", assetName: "", assetCategory: "" };
  const asset = await adminDb().collection("assets").doc(assetId).get();
  if (!asset.exists) throw new ApiError(404, "Asset was not found.");
  if (!isHr(actor)) {
    const allocations = await adminDb().collection("assetAllocations").where("employeeId", "==", requesterId).get();
    const allowed = allocations.docs.some((doc) => text(doc.data().assetId) === assetId && allocationIsOpen(text(doc.data().status)));
    if (!allowed) throw new ApiError(403, "You can link only an asset currently allocated to you.");
  }
  return { assetCode: text(asset.data()?.code), assetName: text(asset.data()?.name), assetCategory: text(asset.data()?.categoryName) };
}

export async function createTicket(actor: SessionUser, input: {
  subject: string; description: string; categoryId: string; subcategory: string; priority: string; assetId: string; clientRequestId: string; requesterEmployeeId?: string;
}) {
  if (actor.role === "kiosk") throw new ApiError(403, "Kiosk devices cannot open helpdesk tickets.");
  const requesterId = isHr(actor) ? (input.requesterEmployeeId || actor.employeeId || "") : (actor.employeeId || "");
  if (!requesterId) throw new ApiError(400, "Choose the employee who is requesting support.");
  if (!isHr(actor) && actor.role !== "employee") throw new ApiError(403, "You cannot create a ticket.");
  rateLimit(`helpdesk:${actor.uid}`, 8, 10 * 60_000);
  const employee = await adminDb().collection("employees").doc(requesterId).get();
  if (!employee.exists) throw new ApiError(404, "Employee was not found.");
  const category = await adminDb().collection("supportCategories").doc(input.categoryId).get();
  if (!category.exists || text(category.data()?.status) !== "active") throw new ApiError(400, "Choose an active category.");
  const subcategories = Array.isArray(category.data()?.subcategories) ? category.data()?.subcategories.map((item: unknown) => text(item)) : [];
  if (subcategories.length > 0 && !subcategories.includes(input.subcategory)) throw new ApiError(400, "Choose a subcategory for this category.");
  const asset = await assertAsset(actor, input.assetId, requesterId);
  const key = input.clientRequestId.trim();
  const existing = await adminDb().collection("supportTickets").where("clientRequestId", "==", key).limit(5).get();
  const match = existing.docs.find((doc) => text(doc.data().requesterId) === requesterId);
  if (match) return { id: match.id, code: text(match.data().code), duplicate: true };
  const timeZone = await zone();
  const start = new Date();
  const sla = await deadlinesFor(input.priority, text(employee.data()?.departmentId), start);
  const department = text(employee.data()?.departmentId) ? await adminDb().collection("departments").doc(text(employee.data()?.departmentId)).get() : null;
  const ref = adminDb().collection("supportTickets").doc();
  const code = await nextCode("supportTicket", "TKT");
  const requesterUserId = await userIdFor(requesterId);
  await ref.set({
    subject: input.subject, description: input.description, categoryId: input.categoryId, subcategory: input.subcategory, priority: input.priority, assetId: input.assetId, clientRequestId: input.clientRequestId,
    code, requesterId, requesterName: text(employee.data()?.fullName), requesterUserId,
    departmentId: text(employee.data()?.departmentId), departmentName: text(department?.data()?.name),
    categoryName: text(category.data()?.name), assetCode: asset.assetCode, assetName: asset.assetName,
    status: "new", assigneeEmployeeId: "", assigneeName: "", assigneeUserId: "", teamId: text(category.data()?.defaultTeamId), teamName: "",
    firstResponseDeadline: sla.firstResponseDeadline, resolutionDeadline: sla.resolutionDeadline, pauseOnPending: sla.pauseOnPending, policyId: sla.policyId,
    pausedMs: 0, pauseStartedAt: "", firstRespondedAt: "", resolvedAt: "", closedAt: "", resolution: "", escalationLevel: 0,
    createdOn: companyToday(timeZone, start), createdAt: FieldValue.serverTimestamp(),
  });
  await adminDb().collection("ticketStatusHistory").add({ ticketId: ref.id, from: "", to: "new", reason: "Ticket created.", actorUid: actor.uid, actorName: actor.displayName, createdAt: FieldValue.serverTimestamp() });
  await notifyRoles(HR_ROLES, { title: "Ticket created", body: `${code}: ${input.subject}`, type: "helpdesk", href: `/admin/helpdesk/tickets/${ref.id}`, dedupeKey: `ticket:${ref.id}:created` });
  await record(actor, "helpdesk.ticket.create", "supportTickets", ref.id, `Created ${code}.`);
  return { id: ref.id, code, duplicate: false };
}

export async function changeStatus(actor: SessionUser, id: string, input: { status: string; reason: string; resolution: string }) {
  requireHr(actor);
  const ref = adminDb().collection("supportTickets").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Ticket was not found.");
  const from = text(snap.data()?.status);
  const reopen = await allowReopen();
  if (!canTransition(from, input.status, reopen)) throw new ApiError(409, "That status change is not available for this ticket.");
  if ((input.status === "cancelled" || input.status === "reopened") && input.reason.trim().length < 2) throw new ApiError(400, "Add a reason for this change.");
  if (input.status === "resolved" && input.resolution.trim().length < 2) throw new ApiError(400, "Add the resolution before resolving the ticket.");
  if (input.status === "closed") {
    const settings = await adminDb().collection("helpdeskSettings").doc("current").get();
    if (settings.data()?.requireFeedbackBeforeClose === true) {
      const feedback = await adminDb().collection("ticketFeedback").doc(id).get();
      if (!feedback.exists) throw new ApiError(409, "Helpdesk settings require requester feedback before this ticket can close.");
    }
  }
  const pauseOn = snap.data()?.pauseOnPending === true;
  const wasPaused = pauseOn && PAUSE_STATUSES.has(from);
  const willPause = pauseOn && PAUSE_STATUSES.has(input.status);
  let pausedMs = Number(snap.data()?.pausedMs ?? 0);
  let pauseStartedAt = text(snap.data()?.pauseStartedAt);
  if (wasPaused && pauseStartedAt && !willPause) {
    const started = Date.parse(pauseStartedAt);
    if (Number.isFinite(started)) pausedMs += Math.max(0, Date.now() - started);
    pauseStartedAt = "";
  }
  if (!wasPaused && willPause) pauseStartedAt = new Date().toISOString();
  const nowIso = new Date().toISOString();
  await ref.update({
    status: input.status, resolution: input.status === "resolved" ? input.resolution.trim() : text(snap.data()?.resolution),
    resolvedAt: input.status === "resolved" ? nowIso : text(snap.data()?.resolvedAt),
    closedAt: input.status === "closed" ? nowIso : input.status === "reopened" ? "" : text(snap.data()?.closedAt),
    pausedMs, pauseStartedAt, updatedAt: FieldValue.serverTimestamp(),
  });
  await adminDb().collection("ticketStatusHistory").add({ ticketId: id, from, to: input.status, reason: input.reason.trim(), actorUid: actor.uid, actorName: actor.displayName, createdAt: FieldValue.serverTimestamp() });
  await notifyUser(text(snap.data()?.requesterUserId), { title: "Ticket updated", body: `${text(snap.data()?.code)} is now ${input.status.replaceAll("_", " ")}.`, type: "helpdesk", href: "/employee/helpdesk", dedupeKey: `ticket:${id}:status:${input.status}:${from}` });
  await record(actor, "helpdesk.ticket.status", "supportTickets", id, `Changed ${text(snap.data()?.code)} from ${from} to ${input.status}.`);
  return { id, status: input.status };
}

export async function assignTicket(actor: SessionUser, id: string, input: { assigneeEmployeeId: string; teamId: string; reason: string }) {
  requireHr(actor);
  const ref = adminDb().collection("supportTickets").doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError(404, "Ticket was not found.");
  const from = text(snap.data()?.status);
  if (TERMINAL_STATUSES.has(from)) throw new ApiError(409, "This ticket cannot be assigned in its current status.");
  const employee = await adminDb().collection("employees").doc(input.assigneeEmployeeId).get();
  if (!employee.exists || text(employee.data()?.status) !== "active") throw new ApiError(409, "Assign the ticket to an active employee.");
  const userId = await userIdFor(input.assigneeEmployeeId);
  if (userId) {
    const user = await adminDb().collection("users").doc(userId).get();
    if (user.exists && user.data()?.active === false) throw new ApiError(409, "That person's login is inactive.");
  }
  const team = input.teamId ? await adminDb().collection("supportTeams").doc(input.teamId).get() : null;
  if (input.teamId && (!team?.exists || text(team.data()?.status) !== "active")) throw new ApiError(400, "Choose an active support team.");
  const members = Array.isArray(team?.data()?.memberIds) ? team?.data()?.memberIds.map((item: unknown) => text(item)) : [];
  if (team?.exists && !members.includes(input.assigneeEmployeeId)) throw new ApiError(409, "Choose an agent who belongs to the selected team.");
  const reopen = await allowReopen();
  const canAssign = canTransition(from, "assigned", reopen);
  const canReassign = ["assigned", "in_progress", "pending_employee", "pending_vendor", "reopened"].includes(from);
  if (!canAssign && !canReassign) throw new ApiError(409, "Open the ticket before assigning it.");
  const nextStatus = canAssign ? "assigned" : from;
  await ref.update({
    assigneeEmployeeId: input.assigneeEmployeeId, assigneeName: text(employee.data()?.fullName), assigneeUserId: userId,
    teamId: input.teamId, teamName: text(team?.data()?.name), status: nextStatus, updatedAt: FieldValue.serverTimestamp(),
  });
  await adminDb().collection("ticketAssignments").add({
    ticketId: id, assigneeEmployeeId: input.assigneeEmployeeId, assigneeName: text(employee.data()?.fullName), teamId: input.teamId, teamName: text(team?.data()?.name),
    reason: input.reason, assignedBy: actor.displayName, assignedByUid: actor.uid, createdAt: FieldValue.serverTimestamp(),
  });
  if (nextStatus !== from) {
    await adminDb().collection("ticketStatusHistory").add({ ticketId: id, from, to: nextStatus, reason: input.reason || "Assigned.", actorUid: actor.uid, actorName: actor.displayName, createdAt: FieldValue.serverTimestamp() });
  }
  const previous = text(snap.data()?.assigneeUserId);
  const dedupe = `ticket:${id}:assign:${input.assigneeEmployeeId}:${input.teamId}`;
  await notifyUser(userId, { title: previous && previous !== userId ? "Ticket reassigned to you" : "Ticket assigned", body: `${text(snap.data()?.code)}: ${text(snap.data()?.subject)}`, type: "helpdesk", href: `/admin/helpdesk/tickets/${id}`, dedupeKey: dedupe });
  await notifyUser(text(snap.data()?.requesterUserId), { title: previous ? "Ticket reassigned" : "Ticket assigned", body: `${text(snap.data()?.code)} is with ${text(employee.data()?.fullName)}.`, type: "helpdesk", href: "/employee/helpdesk", dedupeKey: `${dedupe}:requester` });
  await record(actor, "helpdesk.ticket.assign", "supportTickets", id, `Assigned ${text(snap.data()?.code)} to ${text(employee.data()?.fullName)}.`);
  return { id, status: nextStatus };
}

export async function addComment(actor: SessionUser, id: string, input: { body: string; visibility: string }) {
  const snap = await loadTicket(id);
  const owner = actor.employeeId && text(snap.data()?.requesterId) === actor.employeeId;
  if (!isHr(actor) && !owner) throw new ApiError(403, "You can reply only on your own ticket.");
  if (!isHr(actor) && input.visibility === "internal") throw new ApiError(403, "Internal notes are limited to helpdesk staff.");
  const visibility = isHr(actor) && input.visibility === "internal" ? "internal" : "public";
  if (TERMINAL_STATUSES.has(text(snap.data()?.status)) && text(snap.data()?.status) !== "resolved") throw new ApiError(409, "This ticket is closed for new comments.");
  const ref = adminDb().collection("ticketComments").doc();
  await ref.set({ ticketId: id, body: input.body.trim(), visibility, authorUid: actor.uid, authorName: actor.displayName, authorEmployeeId: actor.employeeId ?? "", createdAt: FieldValue.serverTimestamp() });
  const staffReply = isHr(actor) && visibility === "public" && text(snap.data()?.requesterUserId) !== actor.uid;
  if (staffReply && !text(snap.data()?.firstRespondedAt)) await snap.ref.update({ firstRespondedAt: new Date().toISOString() });
  if (visibility === "public") {
    const target = staffReply ? text(snap.data()?.requesterUserId) : text(snap.data()?.assigneeUserId);
    await notifyUser(target, { title: staffReply ? "Support replied" : "Requester replied", body: `${text(snap.data()?.code)} has a new reply.`, type: "helpdesk", href: staffReply ? "/employee/helpdesk" : `/admin/helpdesk/tickets/${id}`, dedupeKey: `ticket:${id}:comment:${ref.id}` });
  }
  await record(actor, visibility === "internal" ? "helpdesk.note" : "helpdesk.comment", "ticketComments", ref.id, `${visibility === "internal" ? "Added an internal note on" : "Replied on"} ${text(snap.data()?.code)}.`);
  return { id: ref.id, visibility };
}

export async function addTicketFile(actor: SessionUser, id: string, visibilityInput: string, file: { buffer: Buffer; contentType: string; name: string }) {
  const snap = await loadTicket(id);
  const owner = actor.employeeId && text(snap.data()?.requesterId) === actor.employeeId;
  if (!isHr(actor) && !owner) throw new ApiError(403, "You can attach files only to your own ticket.");
  const visibility = isHr(actor) && visibilityInput === "internal" ? "internal" : "public";
  const detected = assertDocument(file.buffer, file.contentType);
  const path = `helpdesk/${id}/${randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 80) || "file"}`;
  await uploadPrivate(path, file.buffer, detected);
  const ref = adminDb().collection("ticketAttachments").doc();
  await ref.set({ ticketId: id, path, name: file.name.slice(0, 160), contentType: detected, visibility, uploadedBy: actor.uid, createdAt: FieldValue.serverTimestamp() });
  await record(actor, "helpdesk.file", "ticketAttachments", ref.id, `Attached a file to ${text(snap.data()?.code)}.`);
  return { id: ref.id };
}

export async function openTicketFile(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("ticketAttachments").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "File was not found.");
  const ticket = await loadTicket(text(snap.data()?.ticketId));
  const owner = actor.employeeId && text(ticket.data()?.requesterId) === actor.employeeId;
  if (!isHr(actor) && !owner) throw new ApiError(403, "You cannot open this file.");
  if (!isHr(actor) && text(snap.data()?.visibility) === "internal") throw new ApiError(403, "You cannot open this file.");
  return { url: await signedReadUrl(text(snap.data()?.path)) };
}

export async function submitFeedback(actor: SessionUser, id: string, input: { rating: number; comments: string }) {
  if (!actor.employeeId) throw new ApiError(403, "Only the requester can submit feedback.");
  const snap = await loadTicket(id);
  if (text(snap.data()?.requesterId) !== actor.employeeId) throw new ApiError(403, "Only the requester can submit feedback.");
  if (!["resolved", "closed"].includes(text(snap.data()?.status))) throw new ApiError(409, "Feedback is available after the ticket is resolved.");
  const ref = adminDb().collection("ticketFeedback").doc(id);
  try {
    await ref.create({ ticketId: id, employeeId: actor.employeeId, rating: input.rating, comments: input.comments.trim(), createdAt: FieldValue.serverTimestamp() });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code === "6" || code === "already-exists") throw new ApiError(409, "Feedback has already been submitted for this ticket.");
    throw error;
  }
  await record(actor, "helpdesk.feedback", "ticketFeedback", id, `Recorded feedback for ${text(snap.data()?.code)}.`);
  return { id, rating: input.rating };
}

export async function myAllocatedAssets(actor: SessionUser) {
  if (!actor.employeeId) return { items: [] };
  const snap = await adminDb().collection("assetAllocations").where("employeeId", "==", actor.employeeId).get();
  const items = snap.docs.filter((doc) => allocationIsOpen(text(doc.data().status))).map((doc) => ({
    assetId: text(doc.data().assetId), assetCode: text(doc.data().assetCode), assetName: text(doc.data().assetName),
  }));
  return { items };
}

export async function createMaintenanceFromTicket(actor: SessionUser, id: string) {
  requireHr(actor);
  const snap = await loadTicket(id);
  const assetId = text(snap.data()?.assetId);
  if (!assetId) throw new ApiError(400, "Link an asset before creating a maintenance request.");
  if (text(snap.data()?.maintenanceId)) throw new ApiError(409, "A maintenance request is already linked to this ticket.");
  const timeZone = await zone();
  const saved = await saveMaintenance(actor, null, {
    assetId, issue: `${text(snap.data()?.code)}: ${text(snap.data()?.subject)}\n${text(snap.data()?.description)}`.slice(0, 2000),
    reportedDate: companyToday(timeZone), technician: "", vendorId: "", priority: "normal", maintenanceType: "corrective",
    startDate: "", completionDate: "", repairCost: null, work: "", parts: "", status: "open", resultingCondition: "",
  });
  await snap.ref.update({ maintenanceId: saved.id, updatedAt: FieldValue.serverTimestamp() });
  await record(actor, "helpdesk.maintenance", "supportTickets", id, `Opened maintenance ${saved.code} from ${text(snap.data()?.code)}.`);
  return { maintenanceId: saved.id, code: saved.code };
}

function teamView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id, code: text(data.code), name: text(data.name), description: text(data.description), departmentId: text(data.departmentId),
    memberIds: Array.isArray(data.memberIds) ? data.memberIds.map((item) => text(item)) : [], leadId: text(data.leadId),
    categoryIds: Array.isArray(data.categoryIds) ? data.categoryIds.map((item) => text(item)) : [], status: text(data.status || "active"),
  };
}

export async function listTeams() {
  const snap = await adminDb().collection("supportTeams").get();
  return { items: snap.docs.map((doc) => teamView(doc.id, doc.data())).sort((a, b) => a.name.localeCompare(b.name)) };
}

export async function saveTeam(actor: SessionUser, id: string | null, input: { name: string; description: string; departmentId: string; memberIds: string[]; leadId: string; categoryIds: string[]; status: string }) {
  requireHr(actor);
  const members = [...new Set(input.memberIds.filter(Boolean))];
  if (input.leadId && !members.includes(input.leadId)) throw new ApiError(400, "The team lead must be a team member.");
  for (const memberId of members) {
    const employee = await adminDb().collection("employees").doc(memberId).get();
    if (!employee.exists || text(employee.data()?.status) !== "active") throw new ApiError(409, "Every team member must be an active employee.");
  }
  const nameLower = input.name.trim().toLowerCase();
  const dup = await adminDb().collection("supportTeams").where("nameLower", "==", nameLower).get();
  if (dup.docs.some((doc) => doc.id !== id)) throw new ApiError(409, "A team with this name already exists.");
  const ref = id ? adminDb().collection("supportTeams").doc(id) : adminDb().collection("supportTeams").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Team was not found.");
  await ref.set({
    ...input, name: input.name.trim(), nameLower, memberIds: members, code: text(current?.data()?.code) || await nextCode("supportTeam", "TM"),
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, "helpdesk.team", "supportTeams", ref.id, `${id ? "Updated" : "Added"} team ${input.name}.`);
  return teamView(ref.id, (await ref.get()).data() ?? {});
}

function slaView(id: string, data: FirebaseFirestore.DocumentData) {
  return {
    id, name: text(data.name), priority: text(data.priority), firstResponseMinutes: Number(data.firstResponseMinutes ?? 0), resolutionMinutes: Number(data.resolutionMinutes ?? 0),
    mode: text(data.mode || "clock"), workStart: text(data.workStart), workEnd: text(data.workEnd),
    workingDays: Array.isArray(data.workingDays) ? data.workingDays.map(Number) : [], excludeHolidays: data.excludeHolidays === true, pauseOnPending: data.pauseOnPending === true, status: text(data.status || "active"),
  };
}

export async function listSla() {
  const snap = await adminDb().collection("supportSlaPolicies").get();
  return { items: snap.docs.map((doc) => slaView(doc.id, doc.data())) };
}

export async function saveSla(actor: SessionUser, id: string | null, input: { name: string; priority: string; firstResponseMinutes: number; resolutionMinutes: number; mode: string; workStart: string; workEnd: string; workingDays: number[]; excludeHolidays: boolean; pauseOnPending: boolean; status: string }) {
  requireHr(actor);
  if (input.mode === "business" && (minutesFromSafe(input.workEnd) <= minutesFromSafe(input.workStart) || input.workingDays.length === 0)) {
    throw new ApiError(400, "Business-hours SLA needs a work window and at least one working day.");
  }
  if (input.status === "active") {
    const existing = await adminDb().collection("supportSlaPolicies").where("priority", "==", input.priority).get();
    if (existing.docs.some((doc) => doc.id !== id && text(doc.data().status || "active") === "active")) throw new ApiError(409, "An active SLA already exists for this priority.");
  }
  const ref = id ? adminDb().collection("supportSlaPolicies").doc(id) : adminDb().collection("supportSlaPolicies").doc();
  await ref.set({ ...input, updatedAt: FieldValue.serverTimestamp(), createdAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "helpdesk.sla", "supportSlaPolicies", ref.id, `Saved SLA ${input.name}. Existing tickets keep the deadlines calculated when they were created.`);
  return slaView(ref.id, (await ref.get()).data() ?? {});
}

function minutesFromSafe(value: string) {
  if (!/^\d{2}:\d{2}$/.test(value)) return Number.NaN;
  return minutesNumber(value);
}

function minutesNumber(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

export async function helpdeskSettings() {
  const snap = await adminDb().collection("helpdeskSettings").doc("current").get();
  const data = snap.data() ?? {};
  const rules = Array.isArray(data.escalationRules) ? data.escalationRules : [];
  return {
    allowReopen: data.allowReopen === true,
    requireFeedbackBeforeClose: data.requireFeedbackBeforeClose === true,
    approachMinutes: Number.isInteger(data.approachMinutes) ? Number(data.approachMinutes) : null,
    escalationRules: rules,
  };
}

export async function saveHelpdeskSettings(actor: SessionUser, input: { allowReopen: boolean; requireFeedbackBeforeClose: boolean; approachMinutes: number | null; escalationRules: { kind: string; afterMinutes: number; notifyAssignee: boolean; notifyLead: boolean; notifyAdmins: boolean; active: boolean }[] }) {
  requireHr(actor);
  await adminDb().collection("helpdeskSettings").doc("current").set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  await record(actor, "helpdesk.settings", "helpdeskSettings", "current", "Updated helpdesk settings.");
  return helpdeskSettings();
}

export async function runEscalations(actor: SessionUser) {
  requireHr(actor);
  const settings = await helpdeskSettings();
  const rules = settings.escalationRules.filter((rule) => rule.active);
  if (rules.length === 0) throw new ApiError(400, "Save an escalation rule before running a check. There is no background scheduler.");
  const tickets = await adminDb().collection("supportTickets").get();
  const teams = await adminDb().collection("supportTeams").get();
  const now = Date.now();
  let created = 0;
  for (const doc of tickets.docs) {
    const status = text(doc.data().status);
    if (status === "closed" || status === "cancelled") continue;
    const createdAt = iso(doc.data().createdAt);
    const ageMinutes = createdAt ? Math.round((now - Date.parse(createdAt)) / 60_000) : 0;
    const clock = slaClock(new Date(), text(doc.data().resolutionDeadline) || null, Number(doc.data().pausedMs ?? 0), text(doc.data().pauseStartedAt) || null);
    for (const rule of rules) {
      const kind = rule.kind;
      const hit = kind === "unassigned" ? !text(doc.data().assigneeEmployeeId) && ageMinutes >= rule.afterMinutes
        : kind === "no_first_response" ? !text(doc.data().firstRespondedAt) && ageMinutes >= rule.afterMinutes
        : kind === "resolution_approaching" ? isApproaching(clock.remainingMs, rule.afterMinutes)
        : kind === "breached" ? clock.state === "breached"
        : kind === "critical_unresolved" ? text(doc.data().priority) === "critical" && !TERMINAL_STATUSES.has(status) && ageMinutes >= rule.afterMinutes
        : false;
      if (!hit) continue;
      const key = createHash("sha256").update(`${doc.id}:${kind}:${rule.afterMinutes}`).digest("hex").slice(0, 40);
      const ref = adminDb().collection("ticketEscalations").doc(key);
      const prior = await ref.get();
      if (prior.exists) continue;
      const level = Number(doc.data().escalationLevel ?? 0) + 1;
      await ref.set({ ticketId: doc.id, kind, level, afterMinutes: rule.afterMinutes, actorName: actor.displayName, createdAt: FieldValue.serverTimestamp() });
      await doc.ref.update({ escalationLevel: level });
      const team = teams.docs.find((item) => item.id === text(doc.data().teamId));
      if (rule.notifyAssignee) await notifyUser(text(doc.data().assigneeUserId), { title: "Ticket escalated", body: `${text(doc.data().code)} matched ${kind.replaceAll("_", " ")}.`, type: "helpdesk", href: `/admin/helpdesk/tickets/${doc.id}`, dedupeKey: `esc:${key}:agent` });
      if (rule.notifyLead && team) await notifyUser(await userIdFor(text(team.data().leadId)), { title: "Team ticket escalated", body: `${text(doc.data().code)} needs attention.`, type: "helpdesk", href: `/admin/helpdesk/tickets/${doc.id}`, dedupeKey: `esc:${key}:lead` });
      if (rule.notifyAdmins) await notifyRoles(HR_ROLES, { title: "Helpdesk escalation", body: `${text(doc.data().code)} matched ${kind.replaceAll("_", " ")}.`, type: "helpdesk", href: `/admin/helpdesk/tickets/${doc.id}`, dedupeKey: `esc:${key}:admin` });
      created += 1;
    }
  }
  await record(actor, "helpdesk.escalation", "ticketEscalations", "run", `Escalation check recorded ${created} new events.`);
  return { created };
}

function articleView(id: string, data: FirebaseFirestore.DocumentData) {
  return { id, code: text(data.code), title: text(data.title), category: text(data.category), content: text(data.content), authorName: text(data.authorName), status: text(data.status || "draft"), createdAt: iso(data.createdAt), updatedAt: iso(data.updatedAt) };
}

export async function listArticles(actor: SessionUser, query = "") {
  const snap = await adminDb().collection("knowledgeBaseArticles").get();
  const needle = query.trim().toLowerCase();
  let items = snap.docs.map((doc) => articleView(doc.id, doc.data()));
  if (!isHr(actor)) items = items.filter((item) => item.status === "published");
  if (needle) items = items.filter((item) => `${item.title} ${item.content} ${item.category}`.toLowerCase().includes(needle));
  return { items: items.sort((a, b) => a.title.localeCompare(b.title)) };
}

export async function getArticle(actor: SessionUser, id: string) {
  const snap = await adminDb().collection("knowledgeBaseArticles").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Article was not found.");
  if (!isHr(actor) && text(snap.data()?.status) !== "published") throw new ApiError(404, "Article was not found.");
  return articleView(id, snap.data() ?? {});
}

export async function saveArticle(actor: SessionUser, id: string | null, input: { title: string; category: string; content: string; status: string }) {
  requireHr(actor);
  const ref = id ? adminDb().collection("knowledgeBaseArticles").doc(id) : adminDb().collection("knowledgeBaseArticles").doc();
  const current = id ? await ref.get() : null;
  if (id && !current?.exists) throw new ApiError(404, "Article was not found.");
  await ref.set({
    ...input, code: text(current?.data()?.code) || await nextCode("knowledgeArticle", "KB"), authorName: text(current?.data()?.authorName) || actor.displayName, authorUid: text(current?.data()?.authorUid) || actor.uid,
    createdAt: current?.data()?.createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  await record(actor, "helpdesk.article", "knowledgeBaseArticles", ref.id, `${id ? "Updated" : "Added"} article ${input.title}.`);
  return articleView(ref.id, (await ref.get()).data() ?? {});
}

export async function helpdeskSummary(actor: SessionUser) {
  requireHr(actor);
  const [tickets, activities, teams] = await Promise.all([
    adminDb().collection("supportTickets").get(),
    adminDb().collection("helpdeskActivities").limit(12).get(),
    adminDb().collection("supportTeams").get(),
  ]);
  const now = new Date();
  const window = await approachMinutes();
  const rows = tickets.docs.map((doc) => ticketBase(doc.id, doc.data(), now, window));
  const count = (status: string) => rows.filter((item) => item.status === status).length;
  const resolutions = rows.flatMap((item) => {
    if (!item.resolvedAt || !item.createdAt) return [];
    const minutes = Math.round((Date.parse(item.resolvedAt) - Date.parse(item.createdAt)) / 60_000);
    return Number.isFinite(minutes) && minutes >= 0 ? [minutes] : [];
  });
  const by = (key: "status" | "priority" | "categoryName" | "departmentName") => {
    const map = new Map<string, number>();
    for (const row of rows) map.set(row[key] || "Not recorded", (map.get(row[key] || "Not recorded") ?? 0) + 1);
    return [...map.entries()].map(([name, value]) => ({ name, count: value }));
  };
  const workload = new Map<string, number>();
  for (const row of rows.filter((item) => !TERMINAL_STATUSES.has(item.status) && item.assigneeName)) workload.set(row.assigneeName, (workload.get(row.assigneeName) ?? 0) + 1);
  return {
    total: rows.length, open: rows.filter((item) => !TERMINAL_STATUSES.has(item.status)).length,
    new: count("new"), assigned: count("assigned"), inProgress: count("in_progress"), pending: count("pending_employee") + count("pending_vendor"),
    resolved: count("resolved"), closed: count("closed"), overdue: rows.filter((item) => item.slaState === "breached" && !TERMINAL_STATUSES.has(item.status)).length,
    approaching: rows.filter((item) => item.approaching && !TERMINAL_STATUSES.has(item.status)).length,
    averageResolutionMinutes: averageMinutes(resolutions), approachConfigured: window !== null,
    statuses: by("status"), priorities: by("priority"), categories: by("categoryName"), departments: by("departmentName"),
    workload: [...workload.entries()].map(([name, count]) => ({ name, count })),
    recent: rows.sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")).slice(0, 8).map((item) => ({ id: item.id, code: item.code, subject: item.subject, status: item.status, priority: item.priority })),
    activity: activities.docs.map((doc) => ({ id: doc.id, summary: text(doc.data().summary), actor: text(doc.data().actorName) })),
    breaches: rows.filter((item) => item.slaState === "breached").slice(0, 8).map((item) => ({ id: item.id, code: item.code, subject: item.subject, status: item.status })),
    teams: teams.size,
  };
}

export async function agentStats(actor: SessionUser) {
  requireHr(actor);
  const [tickets, teams] = await Promise.all([adminDb().collection("supportTickets").get(), adminDb().collection("supportTeams").get()]);
  const members = new Map<string, string>();
  for (const team of teams.docs) {
    const ids = Array.isArray(team.data().memberIds) ? team.data().memberIds.map((item: unknown) => text(item)) : [];
    for (const id of ids) members.set(id, id);
  }
  const rows = tickets.docs.map((doc) => doc.data());
  const people = [...new Set(rows.map((row) => text(row.assigneeEmployeeId)).filter(Boolean).concat([...members.keys()]))];
  const items = people.map((employeeId) => {
    const own = rows.filter((row) => text(row.assigneeEmployeeId) === employeeId);
    const name = text(own.find((row) => text(row.assigneeName))?.assigneeName) || employeeId;
    const responses = own.flatMap((row) => {
      if (!text(row.firstRespondedAt) || !iso(row.createdAt)) return [];
      const minutes = Math.round((Date.parse(text(row.firstRespondedAt)) - Date.parse(iso(row.createdAt) ?? "")) / 60_000);
      return Number.isFinite(minutes) && minutes >= 0 ? [minutes] : [];
    });
    const resolutions = own.flatMap((row) => {
      if (!text(row.resolvedAt) || !iso(row.createdAt)) return [];
      const minutes = Math.round((Date.parse(text(row.resolvedAt)) - Date.parse(iso(row.createdAt) ?? "")) / 60_000);
      return Number.isFinite(minutes) && minutes >= 0 ? [minutes] : [];
    });
    const measured = own.filter((row) => text(row.resolutionDeadline) && (text(row.resolvedAt) || text(row.status) === "closed"));
    const met = measured.filter((row) => text(row.resolvedAt) && Date.parse(text(row.resolvedAt)) <= Date.parse(text(row.resolutionDeadline)) + Number(row.pausedMs ?? 0));
    return {
      employeeId, name, assigned: own.length,
      open: own.filter((row) => !TERMINAL_STATUSES.has(text(row.status))).length,
      resolved: own.filter((row) => text(row.resolvedAt) || text(row.status) === "resolved" || text(row.status) === "closed").length,
      averageResponseMinutes: averageMinutes(responses), averageResolutionMinutes: averageMinutes(resolutions),
      slaSample: measured.length, slaMet: met.length,
    };
  });
  return { items };
}

export async function helpdeskReport(actor: SessionUser, filters: { from?: string; to?: string; departmentId?: string; categoryId?: string; priority?: string; status?: string; assigneeId?: string; format?: string }) {
  requireHr(actor);
  const listed = await listTickets(actor, { from: filters.from, to: filters.to, departmentId: filters.departmentId, categoryId: filters.categoryId, priority: filters.priority, status: filters.status, assigneeId: filters.assigneeId, page: 0 });
  const all = await adminDb().collection("supportTickets").get();
  const now = new Date();
  const window = await approachMinutes();
  let rows = all.docs.map((doc) => ticketBase(doc.id, doc.data(), now, window));
  if (filters.from) rows = rows.filter((item) => item.createdOn >= filters.from!);
  if (filters.to) rows = rows.filter((item) => item.createdOn <= filters.to!);
  if (filters.departmentId) rows = rows.filter((item) => item.departmentId === filters.departmentId);
  if (filters.categoryId) rows = rows.filter((item) => item.categoryId === filters.categoryId);
  if (filters.priority) rows = rows.filter((item) => item.priority === filters.priority);
  if (filters.status) rows = rows.filter((item) => item.status === filters.status);
  if (filters.assigneeId) rows = rows.filter((item) => item.assigneeEmployeeId === filters.assigneeId);
  const feedback = await adminDb().collection("ticketFeedback").get();
  const ratings = feedback.docs.map((doc) => Number(doc.data().rating ?? 0)).filter((value) => value >= 1 && value <= 5);
  const body = {
    summary: rows,
    open: rows.filter((item) => !TERMINAL_STATUSES.has(item.status)),
    closed: rows.filter((item) => item.status === "closed"),
    overdue: rows.filter((item) => item.slaState === "breached" && !TERMINAL_STATUSES.has(item.status)),
    reopened: rows.filter((item) => item.status === "reopened"),
    assets: rows.filter((item) => item.assetId),
    satisfaction: { count: ratings.length, average: averageMinutes(ratings.map((value) => value)) === null ? null : Math.round((ratings.reduce((sum, value) => sum + value, 0) / ratings.length) * 10) / 10 },
    agents: (await agentStats(actor)).items,
    page: listed,
  };
  if (filters.format === "csv") {
    const header = ["Code", "Subject", "Requester", "Department", "Category", "Priority", "Status", "Assignee"].map(csvCell).join(",");
    const lines = rows.map((item) => [item.code, item.subject, item.requesterName, item.departmentName, item.categoryName, item.priority, item.status, item.assigneeName].map(csvCell).join(","));
    return { csv: `\uFEFF${[header, ...lines].join("\n")}` };
  }
  return body;
}
