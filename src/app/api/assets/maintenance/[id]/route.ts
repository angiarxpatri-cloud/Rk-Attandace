import { HR_ROLES } from "@/types";
import { maintenanceSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { saveMaintenance } from "@/lib/server/assets";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await saveMaintenance(actor, id, await readJson(request, maintenanceSchema)));
  });
}
