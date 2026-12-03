import { HR_ROLES } from "@/types";
import { licenseAssignSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { assignLicense } from "@/lib/server/assets";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await assignLicense(actor, id, await readJson(request, licenseAssignSchema)));
  });
}
