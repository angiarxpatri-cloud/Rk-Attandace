import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import type { SessionUser } from "@/types";

export async function audit(actor: Pick<SessionUser, "uid" | "displayName">, entry: {
  action: string;
  entity: string;
  entityId: string;
  summary: string;
}) {
  await adminDb().collection("auditLogs").add({
    actorUid: actor.uid,
    actorName: actor.displayName,
    ...entry,
    createdAt: FieldValue.serverTimestamp(),
  });
}
