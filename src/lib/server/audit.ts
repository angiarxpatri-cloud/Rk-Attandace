import "server-only";
import { FieldValue, Timestamp, type DocumentSnapshot } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { auditChanges, auditResult, csvCell, scrubAudit, type AuditChange } from "@/lib/audit-shape";
import { ApiError } from "@/lib/server/http";
import { iso } from "@/lib/server/mappers";
import { addDays, companyToday, zonedDateTimeToUtc } from "@/lib/time";
import type { SessionUser } from "@/types";

type AuditEntry = {
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  module?: string;
  reason?: string;
  result?: "success" | "failure";
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
};

function auditDocument(actor: Pick<SessionUser, "uid" | "displayName"> & { role?: string }, entry: AuditEntry) {
  const before = scrubAudit(entry.before);
  const after = scrubAudit(entry.after);
  const oneLine = (value: string, max: number) => value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return {
    actorUid: actor.uid,
    actorName: oneLine(actor.displayName || "", 120),
    actorRole: actor.role ?? "",
    action: oneLine(entry.action, 80),
    module: oneLine(entry.module ?? entry.entity, 80),
    entity: oneLine(entry.entity, 80),
    entityId: oneLine(entry.entityId, 120),
    summary: oneLine(entry.summary, 300),
    reason: oneLine(entry.reason ?? "", 300),
    result: auditResult(entry.action, entry.result),
    before,
    after,
    changes: auditChanges(before, after),
    createdAt: FieldValue.serverTimestamp(),
  };
}

export async function audit(actor: Pick<SessionUser, "uid" | "displayName"> & { role?: string }, entry: AuditEntry) {
  await adminDb().collection("auditLogs").add(auditDocument(actor, entry));
}

/** Write the audit document in the same transaction as the business change. Do not call this and audit() for one commit. */
export function stageAudit(writer: { set: (ref: FirebaseFirestore.DocumentReference, data: FirebaseFirestore.DocumentData) => unknown }, actor: Pick<SessionUser, "uid" | "displayName"> & { role?: string }, entry: AuditEntry) {
  writer.set(adminDb().collection("auditLogs").doc(), auditDocument(actor, entry));
}

export type AuditItem = {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  module: string;
  entity: string;
  entityId: string;
  summary: string;
  reason: string;
  result: "success" | "failure";
  changes: AuditChange[];
  createdAt: string | null;
};

function mapLog(id: string, data: FirebaseFirestore.DocumentData): AuditItem {
  const before = data.before && typeof data.before === "object" ? data.before as Record<string, unknown> : null;
  const after = data.after && typeof data.after === "object" ? data.after as Record<string, unknown> : null;
  const stored = Array.isArray(data.changes) ? data.changes as AuditChange[] : [];
  return {
    id,
    actorUid: String(data.actorUid ?? ""),
    actorName: String(data.actorName ?? ""),
    actorRole: String(data.actorRole ?? ""),
    action: String(data.action ?? ""),
    module: String(data.module ?? data.entity ?? ""),
    entity: String(data.entity ?? ""),
    entityId: String(data.entityId ?? ""),
    summary: String(data.summary ?? ""),
    reason: String(data.reason ?? ""),
    result: auditResult(String(data.action ?? ""), typeof data.result === "string" ? data.result : undefined),
    changes: stored.length ? stored : auditChanges(before, after),
    createdAt: iso(data.createdAt),
  };
}

function hiddenFrom(role: string, item: AuditItem) {
  return role === "hr_admin" && (item.action.startsWith("auth.") || item.action.startsWith("user.password"));
}

function matches(item: AuditItem, filters: { moduleName: string; action: string; role: string; status: string; q: string; from: string; to: string; zone: string }) {
  if (filters.moduleName && item.module !== filters.moduleName && item.entity !== filters.moduleName) return false;
  if (filters.action && item.action !== filters.action && !item.action.startsWith(`${filters.action}.`)) return false;
  if (filters.role && item.actorRole !== filters.role) return false;
  if (filters.status && item.result !== filters.status) return false;
  if (filters.q && !`${item.actorName} ${item.summary} ${item.entityId} ${item.action}`.toLowerCase().includes(filters.q)) return false;
  const day = item.createdAt ? companyToday(filters.zone, new Date(item.createdAt)) : "";
  if (filters.from && day < filters.from) return false;
  if (filters.to && day > filters.to) return false;
  return true;
}

function tally(items: AuditItem[], key: "module" | "action" | "actorRole") {
  const counts = new Map<string, number>();
  items.forEach((item) => {
    const name = item[key] || "unknown";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count }));
}

export async function listAudit(actor: SessionUser, url: URL, options?: { pageSize?: number; scanCap?: number }) {
  const pageSize = options?.pageSize ?? 25;
  const scanCap = options?.scanCap ?? 400;
  const { getSettings } = await import("@/lib/server/settings");
  const settings = await getSettings();
  const zone = settings.timezone;
  const filters = {
    moduleName: url.searchParams.get("module") || "",
    action: url.searchParams.get("action") || "",
    role: url.searchParams.get("role") || "",
    status: url.searchParams.get("status") || "",
    q: (url.searchParams.get("q") || "").trim().toLowerCase(),
    from: url.searchParams.get("from") || "",
    to: url.searchParams.get("to") || "",
    zone,
  };
  if ((filters.from && !/^\d{4}-\d{2}-\d{2}$/.test(filters.from)) || (filters.to && !/^\d{4}-\d{2}-\d{2}$/.test(filters.to))) {
    throw new ApiError(400, "Use a valid date range.");
  }
  if (filters.from && filters.to && filters.from > filters.to) throw new ApiError(400, "The start date cannot be after the end date.");
  const start = filters.from ? Timestamp.fromDate(zonedDateTimeToUtc(filters.from, "00:00", zone)) : null;
  const end = filters.to ? Timestamp.fromDate(new Date(zonedDateTimeToUtc(addDays(filters.to, 1), "00:00", zone).getTime() - 1)) : null;
  let countQuery: FirebaseFirestore.Query = adminDb().collection("auditLogs");
  if (start) countQuery = countQuery.where("createdAt", ">=", start);
  if (end) countQuery = countQuery.where("createdAt", "<=", end);
  const rangeCount = actor.role === "super_admin" ? (await countQuery.count().get()).data().count : null;

  let cursor: DocumentSnapshot | null = null;
  const cursorId = url.searchParams.get("cursor") || "";
  if (cursorId) {
    const snap = await adminDb().collection("auditLogs").doc(cursorId).get();
    if (snap.exists) cursor = snap;
  }

  const items: AuditItem[] = [];
  let scanned = 0;
  let exhausted = false;
  let endDoc: DocumentSnapshot | null = null;
  while (items.length <= pageSize && scanned < scanCap) {
    let query: FirebaseFirestore.Query = adminDb().collection("auditLogs").orderBy("createdAt", "desc");
    if (start) query = query.where("createdAt", ">=", start);
    if (end) query = query.where("createdAt", "<=", end);
    if (cursor) query = query.startAfter(cursor);
    const snap = await query.limit(50).get();
    if (snap.empty) {
      exhausted = true;
      break;
    }
    scanned += snap.size;
    cursor = snap.docs[snap.docs.length - 1] ?? cursor;
    endDoc = cursor;
    if (snap.size < 50) exhausted = true;
    for (const doc of snap.docs) {
      const item = mapLog(doc.id, doc.data());
      if (hiddenFrom(actor.role, item) || !matches(item, filters)) continue;
      items.push(item);
      if (items.length > pageSize) break;
    }
    if (exhausted) break;
  }

  const page = items.slice(0, pageSize);
  const nextCursor = items.length > pageSize ? page[page.length - 1]?.id ?? "" : !exhausted && endDoc ? endDoc.id : "";
  return {
    items: page,
    pageSize,
    nextCursor,
    rangeCount,
    summary: {
      page: page.length,
      success: page.filter((item) => item.result === "success").length,
      failure: page.filter((item) => item.result === "failure").length,
      modules: tally(page, "module"),
      actions: tally(page, "action"),
      roles: tally(page, "actorRole"),
    },
  };
}

export function auditCsv(items: AuditItem[]) {
  const header = ["When", "Actor", "Role", "Result", "Action", "Module", "Target", "Summary"].map(csvCell).join(",");
  const lines = items.map((item) => [item.createdAt, item.actorName, item.actorRole, item.result, item.action, item.module, item.entityId, item.summary].map(csvCell).join(","));
  return [header, ...lines].join("\n");
}
