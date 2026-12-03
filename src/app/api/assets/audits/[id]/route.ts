import { HR_ROLES } from "@/types";
import { assetAuditSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { auditReport, saveAudit } from "@/lib/server/assets";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await auditReport(id));
  });
}

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await saveAudit(actor, id, await readJson(request, assetAuditSchema)));
  });
}
