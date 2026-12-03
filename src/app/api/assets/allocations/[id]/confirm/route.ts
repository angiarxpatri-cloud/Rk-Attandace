import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { confirmAllocation } from "@/lib/server/assets";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await confirmAllocation(actor, id));
  });
}
