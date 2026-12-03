import { z } from "zod";
import { HR_ROLES } from "@/types";
import { APPLICATION_STATUSES } from "@/lib/recruitment";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { moveStage } from "@/lib/server/recruitment";

const schema = z.object({ status: z.enum(APPLICATION_STATUSES) });
type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    const body = await readJson(request, schema);
    return Response.json(await moveStage(actor, id, body.status));
  });
}
