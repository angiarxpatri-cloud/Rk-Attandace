import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { resolveQr } from "@/lib/server/assets";

type Context = { params: Promise<{ token: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin", "employee"]);
    const { token } = await context.params;
    return Response.json(await resolveQr(actor, token));
  });
}
