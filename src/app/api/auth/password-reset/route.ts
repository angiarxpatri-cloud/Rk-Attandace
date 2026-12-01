import { z } from "zod";
import { audit } from "@/lib/server/audit";
import { readJson, withApi } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

const schema = z.object({ email: z.email("Enter a valid work email.") });

export async function POST(request: Request) {
  return withApi(async () => {
    const body = await readJson(request, schema);
    const email = body.email.toLowerCase();
    rateLimit("reset:all", 30, 15 * 60_000);
    rateLimit(`reset:${email}`, 5, 15 * 60_000);
    await audit({ uid: "anonymous", displayName: email, role: "" }, {
      action: "auth.password_reset",
      entity: "users",
      entityId: "",
      summary: "A password reset was requested.",
    });
    return Response.json({ ok: true });
  });
}
