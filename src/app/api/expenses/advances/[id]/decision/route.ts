import { HR_ROLES } from "@/types";
import { advanceDecisionSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { decideAdvance } from "@/lib/server/expenses";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await decideAdvance(actor, id, await readJson(request, advanceDecisionSchema)));
  });
}
