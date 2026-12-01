import { HR_ROLES } from "@/types";
import { salaryStructureSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { saveStructure } from "@/lib/server/payroll";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    const input = await readJson(request, salaryStructureSchema);
    return Response.json(await saveStructure(actor, id, input));
  });
}
