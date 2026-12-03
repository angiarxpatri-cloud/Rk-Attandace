import { HR_ROLES } from "@/types";
import { trainingStatusSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { setCourseStatus } from "@/lib/server/training";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    const body = await readJson(request, trainingStatusSchema);
    return Response.json(await setCourseStatus(await requireUser(HR_ROLES), id, body.status));
  });
}
