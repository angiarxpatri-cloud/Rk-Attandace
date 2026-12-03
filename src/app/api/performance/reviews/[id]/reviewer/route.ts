import { HR_ROLES } from "@/types";
import { reviewManagerSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { assignReviewManager } from "@/lib/server/performance";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    const input = await readJson(request, reviewManagerSchema);
    return Response.json(await assignReviewManager(actor, id, input.managerId));
  });
}
