import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { withApi } from "@/lib/server/http";

export async function POST() {
  return withApi(async () => {
    const actor = await requireAuth();
    await audit(actor, {
      action: "auth.password_changed",
      entity: "users",
      entityId: actor.uid,
      summary: "Changed their own password.",
    });
    return NextResponse.json({ ok: true });
  });
}
