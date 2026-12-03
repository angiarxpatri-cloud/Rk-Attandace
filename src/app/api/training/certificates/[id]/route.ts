import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { certificatePdf } from "@/lib/server/training";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    const file = await certificatePdf(await requireUser([...HR_ROLES, "employee"]), id);
    return new Response(file.buffer, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${file.filename}"` } });
  });
}
