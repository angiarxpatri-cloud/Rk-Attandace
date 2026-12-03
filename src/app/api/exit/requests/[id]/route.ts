import { HR_ROLES } from "@/types";
import { resignationSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { getResignation, saveResignation } from "@/lib/server/exit";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await getResignation(await requireUser([...HR_ROLES, "employee"]), id));
  });
}

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await saveResignation(await requireUser(["employee"]), id, await readJson(request, resignationSchema)));
  });
}
