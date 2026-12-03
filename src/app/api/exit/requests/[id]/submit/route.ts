import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { submitResignation } from "@/lib/server/exit";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await submitResignation(await requireUser(["employee"]), id));
  });
}
