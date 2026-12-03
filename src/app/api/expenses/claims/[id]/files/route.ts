import { requireUser } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";
import { addReceipt } from "@/lib/server/expenses";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    const { id } = await context.params;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Choose a receipt.");
    return Response.json(await addReceipt(actor, id, Number(form.get("itemIndex") || 0), { buffer: Buffer.from(await file.arrayBuffer()), contentType: file.type || "application/octet-stream", name: file.name || "receipt" }));
  });
}
