import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { submitClaim } from "@/lib/server/expenses";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    const { id } = await context.params;
    return Response.json(await submitClaim(actor, id));
  });
}
