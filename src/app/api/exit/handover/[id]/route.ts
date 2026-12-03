import { HR_ROLES } from "@/types";
import { handoverStatusSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { updateHandover } from "@/lib/server/exit";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await updateHandover(await requireUser([...HR_ROLES, "employee"]), id, await readJson(request, handoverStatusSchema)));
  });
}
