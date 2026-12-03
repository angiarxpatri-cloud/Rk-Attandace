import { trainingPositionSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { savePosition } from "@/lib/server/training";

type Context = { params: Promise<{ id: string; lessonId: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const { id, lessonId } = await context.params;
    const body = await readJson(request, trainingPositionSchema);
    return Response.json(await savePosition(await requireUser(["employee"]), id, lessonId, body.seconds));
  });
}
