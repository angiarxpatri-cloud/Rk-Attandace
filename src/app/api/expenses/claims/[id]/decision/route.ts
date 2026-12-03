import { HR_ROLES } from "@/types";
import { expenseDecisionSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { decideClaim } from "@/lib/server/expenses";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser([...HR_ROLES, "employee"]);
    const { id } = await context.params;
    return Response.json(await decideClaim(actor, id, await readJson(request, expenseDecisionSchema)));
  });
}
