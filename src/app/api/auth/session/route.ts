import { z } from "zod";
import { clearSession, establishSession, requireAuth } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { readJson, withApi } from "@/lib/server/http";

const schema = z.object({
  idToken: z.string().min(20),
  remember: z.boolean().optional().default(false),
});

export async function POST(request: Request) {
  return withApi(async () => {
    const body = await readJson(request, schema);
    return Response.json(await establishSession(body.idToken, body.remember));
  });
}

export async function DELETE() {
  return withApi(async () => {
    try {
      const user = await requireAuth();
      await audit(user, { action: "auth.logout", entity: "users", entityId: user.uid, summary: `${user.displayName} signed out.` });
    } catch {
      // The cookie can already be missing or expired.
    }
    await clearSession();
    return Response.json({ ok: true });
  });
}
