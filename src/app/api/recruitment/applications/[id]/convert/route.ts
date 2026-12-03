import { HR_ROLES } from "@/types";
import { employeeSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { convertApplication } from "@/lib/server/recruitment";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await convertApplication(actor, id, await readJson(request, employeeSchema)));
  });
}
