import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import type { AppNotification, UserRole } from "@/types";
import { iso } from "@/lib/server/mappers";

export async function notifyUser(userId: string | null | undefined, input: {
  title: string;
  body: string;
  type: string;
  href: string;
}) {
  if (!userId) return;
  await adminDb().collection("notifications").add({
    userId,
    ...input,
    read: false,
    createdAt: FieldValue.serverTimestamp(),
  });
}

export async function notifyRoles(roles: UserRole[], input: {
  title: string;
  body: string;
  type: string;
  href: string;
}) {
  if (roles.length === 0) return;
  const snap = await adminDb().collection("users").where("role", "in", roles).get();
  const batch = adminDb().batch();
  let count = 0;
  snap.docs.forEach((doc) => {
    if (doc.data().active === false) return;
    batch.set(adminDb().collection("notifications").doc(), {
      userId: doc.id,
      ...input,
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });
    count += 1;
  });
  if (count) await batch.commit();
}

export async function listNotifications(userId: string) {
  const snap = await adminDb().collection("notifications").where("userId", "==", userId).get();
  const items: AppNotification[] = snap.docs
    .map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        userId,
        title: String(data.title ?? ""),
        body: String(data.body ?? ""),
        type: String(data.type ?? ""),
        href: String(data.href ?? ""),
        read: data.read === true,
        createdAt: iso(data.createdAt),
      };
    })
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
    .slice(0, 40);
  return { items, unread: items.filter((item) => !item.read).length };
}

export async function markNotifications(userId: string, input: { ids?: string[]; all?: boolean }) {
  const snap = await adminDb().collection("notifications").where("userId", "==", userId).get();
  const batch = adminDb().batch();
  let writes = 0;
  snap.docs.forEach((doc) => {
    if (writes >= 400) return;
    const selected = input.all || input.ids?.includes(doc.id);
    if (!selected || doc.data().read === true) return;
    batch.set(doc.ref, { read: true }, { merge: true });
    writes += 1;
  });
  if (writes) await batch.commit();
  return listNotifications(userId);
}
