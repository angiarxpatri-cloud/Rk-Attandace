import { HR_ROLES } from "@/types";
import { offboardingUpdateSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { updateOffboarding } from "@/lib/server/exit";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await updateOffboarding(await requireUser(HR_ROLES), id, await readJson(request, offboardingUpdateSchema)));
  });
}
