import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";
import { addRecruitmentDocument } from "@/lib/server/recruitment";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    const form = await request.formData();
    const file = form.get("file");
    const kind = String(form.get("kind") || "");
    if (!(file instanceof File)) throw new ApiError(400, "Choose a file.");
    return Response.json(await addRecruitmentDocument(actor, id, kind, { buffer: Buffer.from(await file.arrayBuffer()), contentType: file.type || "application/octet-stream", name: file.name || "document" }));
  });
}
