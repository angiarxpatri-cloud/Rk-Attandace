import { HR_ROLES } from "@/types";
import { trainingAttemptSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { getAttempt, saveAttempt } from "@/lib/server/training";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await getAttempt(await requireUser([...HR_ROLES, "employee"]), id));
  });
}

export async function PUT(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await saveAttempt(await requireUser(["employee"]), id, await readJson(request, trainingAttemptSchema)));
  });
}
