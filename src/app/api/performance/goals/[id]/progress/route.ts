import { goalProgressSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { updateGoalProgress } from "@/lib/server/performance";

const ROLES = ["super_admin", "hr_admin", "employee"] as const;
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser([...ROLES]);
    const { id } = await context.params;
    return Response.json(await updateGoalProgress(actor, id, await readJson(request, goalProgressSchema)));
  });
}
