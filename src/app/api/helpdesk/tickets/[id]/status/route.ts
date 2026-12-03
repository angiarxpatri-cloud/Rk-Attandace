import { HR_ROLES } from "@/types";
import { ticketStatusSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { changeStatus } from "@/lib/server/helpdesk";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await changeStatus(actor, id, await readJson(request, ticketStatusSchema)));
  });
}
