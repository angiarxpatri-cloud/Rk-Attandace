import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { offerLetter } from "@/lib/server/recruitment";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const { id } = await context.params;
    const file = await offerLetter(id);
    const filename = file.filename.replace(/[^A-Za-z0-9._-]+/g, "-");
    return new Response(file.buffer, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${filename}"` } });
  });
}
