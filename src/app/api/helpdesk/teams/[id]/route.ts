import { HR_ROLES } from "@/types";
import { supportTeamSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { saveTeam } from "@/lib/server/helpdesk";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await saveTeam(actor, id, await readJson(request, supportTeamSchema)));
  });
}
