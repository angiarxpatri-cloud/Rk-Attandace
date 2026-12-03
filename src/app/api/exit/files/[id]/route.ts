import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { openExitFile } from "@/lib/server/exit";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await openExitFile(await requireUser([...HR_ROLES, "employee"]), id));
  });
}
