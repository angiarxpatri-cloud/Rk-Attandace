import { HR_ROLES } from "@/types";
import { cycleStatusSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { setCycleStatus } from "@/lib/server/performance";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    const input = await readJson(request, cycleStatusSchema);
    return Response.json(await setCycleStatus(actor, id, input.status));
  });
}
