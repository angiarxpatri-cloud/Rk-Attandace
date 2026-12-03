import { withApi } from "@/lib/server/http";
import { publicOpening } from "@/lib/server/recruitment";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await publicOpening(id));
  });
}
