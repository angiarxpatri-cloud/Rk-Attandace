import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { openPerformanceDocument } from "@/lib/server/performance";

const ROLES = ["super_admin", "hr_admin", "employee"] as const;
type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser([...ROLES]);
    const { id } = await context.params;
    return Response.json(await openPerformanceDocument(actor, id));
  });
}
