import { HR_ROLES } from "@/types";
import { candidatePatchSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { getApplication, updateApplication } from "@/lib/server/recruitment";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await getApplication(id));
  });
}

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await updateApplication(actor, id, await readJson(request, candidatePatchSchema)));
  });
}
