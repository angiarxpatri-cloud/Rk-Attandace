import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";
import { uploadLessonFile } from "@/lib/server/training";

type Context = { params: Promise<{ id: string; lessonId: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const { id, lessonId } = await context.params;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Choose a learning file.");
    return Response.json(await uploadLessonFile(await requireUser(HR_ROLES), id, lessonId, { buffer: Buffer.from(await file.arrayBuffer()), contentType: file.type || "application/octet-stream", name: file.name || "file" }));
  });
}
