import { NextResponse } from "next/server";
import { z } from "zod";
import { FieldValue } from "firebase-admin/firestore";
import { requireAdmin } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { adminDb } from "@/lib/firebase/admin";
import { readJson, withApi } from "@/lib/server/http";

const schema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  name: z.string().trim().min(2).max(80),
});

export async function GET() {
  return withApi(async () => {
    await requireAdmin();
    const snap = await adminDb().collection("holidays").orderBy("date", "desc").limit(100).get();
    return NextResponse.json({
      items: snap.docs.map((doc) => ({ id: doc.id, date: String(doc.data().date ?? ""), name: String(doc.data().name ?? "") })),
    });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireAdmin();
    const input = await readJson(request, schema);
    const ref = adminDb().collection("holidays").doc(input.date);
    await ref.set({ ...input, createdAt: FieldValue.serverTimestamp(), createdBy: actor.uid });
    await audit(actor, { action: "holiday.create", entity: "holidays", entityId: ref.id, summary: `Added holiday ${input.name} on ${input.date}.` });
    return NextResponse.json({ id: ref.id });
  });
}
