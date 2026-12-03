import { HR_ROLES } from "@/types";
import { ticketAssignSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { assignTicket } from "@/lib/server/helpdesk";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await assignTicket(actor, id, await readJson(request, ticketAssignSchema)));
  });
}
