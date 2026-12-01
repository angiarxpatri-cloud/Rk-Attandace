import { z } from "zod";
import { audit } from "@/lib/server/audit";
import { readJson, withApi } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";

const schema = z.object({ email: z.email("Enter a valid work email.") });

export async function POST(request: Request) {
  return withApi(async () => {
    const body = await readJson(request, schema);
    rateLimit("denied:all", 200, 15 * 60_000);
    rateLimit(`denied:${body.email.toLowerCase()}`, 8, 15 * 60_000);
    await audit({ uid: "anonymous", displayName: body.email, role: "" }, {
      action: "auth.login_failed",
      entity: "users",
      entityId: "",
      summary: `Failed sign-in for ${body.email}.`,
      result: "failure",
    });
    return Response.json({ ok: true });
  });
}
