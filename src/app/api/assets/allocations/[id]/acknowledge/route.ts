import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { acknowledgeAllocation } from "@/lib/server/assets";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    const { id } = await context.params;
    return Response.json(await acknowledgeAllocation(actor, id));
  });
}
