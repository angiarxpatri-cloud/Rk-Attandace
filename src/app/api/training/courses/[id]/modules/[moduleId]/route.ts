import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { deleteModule } from "@/lib/server/training";

type Context = { params: Promise<{ id: string; moduleId: string }> };

export async function DELETE(_request: Request, context: Context) {
  return withApi(async () => {
    const { id, moduleId } = await context.params;
    return Response.json(await deleteModule(await requireUser(HR_ROLES), id, moduleId));
  });
}
