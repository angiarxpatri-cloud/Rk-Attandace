import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { registerSession } from "@/lib/server/training";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await registerSession(await requireUser(["employee"]), id));
  });
}
