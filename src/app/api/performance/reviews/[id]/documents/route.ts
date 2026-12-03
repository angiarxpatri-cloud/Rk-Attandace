import { requireUser } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";
import { addPerformanceDocument } from "@/lib/server/performance";

const ROLES = ["super_admin", "hr_admin", "employee"] as const;
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser([...ROLES]);
    const { id } = await context.params;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Choose a file.");
    return Response.json(await addPerformanceDocument(actor, id, { buffer: Buffer.from(await file.arrayBuffer()), contentType: file.type || "application/octet-stream", name: file.name || "document" }));
  });
}
