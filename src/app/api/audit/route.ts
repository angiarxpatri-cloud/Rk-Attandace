import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { adminDb } from "@/lib/firebase/admin";
import { iso } from "@/lib/server/mappers";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const snap = await adminDb().collection("auditLogs").orderBy("createdAt", "desc").limit(40).get();
    const items = snap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id,
        actorUid: String(data.actorUid ?? ""),
        actorName: String(data.actorName ?? ""),
        action: String(data.action ?? ""),
        entity: String(data.entity ?? ""),
        entityId: String(data.entityId ?? ""),
        summary: String(data.summary ?? ""),
        createdAt: iso(data.createdAt),
      };
    });
    return NextResponse.json({ items });
  });
}
