import "server-only";
import { createHash } from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import type { AppNotification, UserRole } from "@/types";
import { ApiError } from "@/lib/server/http";
import { internalPath } from "@/lib/utils";
import { iso } from "@/lib/server/mappers";
import { sendPush } from "@/lib/server/push";

export type NotificationInput = {
  title: string;
  body: string;
  type: string;
  href: string;
  dedupeKey?: string;
};

function noteId(userId: string, dedupeKey?: string) {
  if (!dedupeKey) return adminDb().collection("notifications").doc().id;
  return createHash("sha256").update(`${userId}:${dedupeKey}`).digest("hex").slice(0, 40);
}

export async function createNotification(userId: string | null | undefined, input: NotificationInput) {
  if (!userId) return;
  const ref = adminDb().collection("notifications").doc(noteId(userId, input.dedupeKey));
  try {
    await ref.create({
      userId,
      title: input.title,
      body: input.body,
      type: input.type,
      href: input.href,
      dedupeKey: input.dedupeKey ?? "",
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
    void sendPush(userId, input);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code !== "6" && code !== "already-exists") throw error;
  }
}

export async function notifyUser(userId: string | null | undefined, input: NotificationInput) {
  await createNotification(userId, input);
}

export async function createBulkNotifications(userIds: string[], input: NotificationInput) {
  const unique = [...new Set(userIds.filter(Boolean))];
  for (let index = 0; index < unique.length; index += 400) {
    const slice = unique.slice(index, index + 400);
    await Promise.all(slice.map((userId) => createNotification(userId, input)));
  }
  return unique.length;
}

export async function notifyRoles(roles: UserRole[], input: NotificationInput) {
  if (roles.length === 0) return;
  const snap = await adminDb().collection("users").where("role", "in", roles).get();
  const ids = snap.docs.filter((doc) => doc.data().active !== false).map((doc) => doc.id);
  await createBulkNotifications(ids, input);
}

function mapNote(id: string, data: FirebaseFirestore.DocumentData): AppNotification {
  return {
    id,
    userId: String(data.userId ?? ""),
    title: String(data.title ?? ""),
    body: String(data.body ?? ""),
    type: String(data.type ?? ""),
    href: String(data.href ?? ""),
    read: data.read === true,
    createdAt: iso(data.createdAt),
  };
}

export async function listNotifications(userId: string, filters: { type?: string; read?: string; q?: string; from?: string; to?: string; page?: number } = {}) {
  const snap = await adminDb().collection("notifications").where("userId", "==", userId).get();
  const all = snap.docs.map((doc) => mapNote(doc.id, doc.data())).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const needle = filters.q?.trim().toLowerCase() ?? "";
  const matched = all.filter((item) => {
    if (filters.type && item.type !== filters.type) return false;
    if (filters.read === "read" && !item.read) return false;
    if (filters.read === "unread" && item.read) return false;
    if (needle && !`${item.title} ${item.body}`.toLowerCase().includes(needle)) return false;
    const day = (item.createdAt ?? "").slice(0, 10);
    if (filters.from && day && day < filters.from) return false;
    if (filters.to && day && day > filters.to) return false;
    return true;
  });
  const pageSize = 20;
  const page = Number.isFinite(filters.page) ? Math.max(0, Number(filters.page)) : 0;
  return { items: matched.slice(page * pageSize, page * pageSize + pageSize), unread: all.filter((item) => !item.read).length, page, pageSize, total: matched.length };
}

export async function listAdminNotifications(filters: { type?: string; employeeId?: string; q?: string }) {
  const snap = await adminDb().collection("notifications").orderBy("createdAt", "desc").limit(200).get();
  let userId = "";
  if (filters.employeeId) {
    const employee = await adminDb().collection("employees").doc(filters.employeeId).get();
    userId = String(employee.data()?.authUid ?? "");
  }
  const needle = filters.q?.trim().toLowerCase() ?? "";
  const items = snap.docs
    .map((doc) => mapNote(doc.id, doc.data()))
    .filter((item) => !filters.type || item.type === filters.type)
    .filter((item) => !filters.employeeId || item.userId === userId)
    .filter((item) => !needle || `${item.title} ${item.body}`.toLowerCase().includes(needle));
  return { items };
}

export async function sendManagedNotification(input: { title: string; body: string; href: string; employeeIds: string[]; departmentId: string; everyone: boolean }) {
  const employees = await adminDb().collection("employees").where("status", "==", "active").get();
  const selected = new Set(input.employeeIds);
  const recipients = employees.docs.flatMap((doc) => {
    const data = doc.data();
    const authUid = String(data.authUid ?? "");
    if (!authUid) return [];
    const matched = input.everyone || (input.departmentId && data.departmentId === input.departmentId) || selected.has(doc.id);
    return matched ? [authUid] : [];
  });
  if (!recipients.length) throw new ApiError(400, "No active employees matched that audience.");
  const href = internalPath(input.href || "/employee/notifications");
  if (!href.startsWith("/employee/")) throw new ApiError(400, "Employee notification links must stay inside the employee portal.");
  const stamp = new Date().toISOString().slice(0, 16);
  const count = await createBulkNotifications(recipients, {
    title: input.title,
    body: input.body,
    type: "message",
    href,
    dedupeKey: `admin:${stamp}:${input.title}`,
  });
  return { count };
}

export async function deleteOwnNotification(userId: string, id: string) {
  const ref = adminDb().collection("notifications").doc(id);
  const snap = await ref.get();
  if (!snap.exists || snap.data()?.userId !== userId) throw new ApiError(404, "Notification was not found.");
  await ref.delete();
}

export async function markNotifications(userId: string, input: { ids?: string[]; all?: boolean }) {
  const snap = await adminDb().collection("notifications").where("userId", "==", userId).get();
  const targets = snap.docs.filter((doc) => (input.all || input.ids?.includes(doc.id)) && doc.data().read !== true);
  for (let index = 0; index < targets.length; index += 400) {
    const batch = adminDb().batch();
    targets.slice(index, index + 400).forEach((doc) => batch.set(doc.ref, { read: true }, { merge: true }));
    await batch.commit();
  }
  return listNotifications(userId);
}
