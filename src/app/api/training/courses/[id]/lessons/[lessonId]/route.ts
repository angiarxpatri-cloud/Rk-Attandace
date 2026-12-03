import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { deleteLesson } from "@/lib/server/training";

type Context = { params: Promise<{ id: string; lessonId: string }> };

export async function DELETE(_request: Request, context: Context) {
  return withApi(async () => {
    const { id, lessonId } = await context.params;
    return Response.json(await deleteLesson(await requireUser(HR_ROLES), id, lessonId));
  });
}
