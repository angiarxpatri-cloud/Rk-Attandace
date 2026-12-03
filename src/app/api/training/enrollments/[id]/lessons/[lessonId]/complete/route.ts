import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { completeLesson } from "@/lib/server/training";

type Context = { params: Promise<{ id: string; lessonId: string }> };

export async function POST(_request: Request, context: Context) {
  return withApi(async () => {
    const { id, lessonId } = await context.params;
    return Response.json(await completeLesson(await requireUser(["employee"]), id, lessonId));
  });
}
