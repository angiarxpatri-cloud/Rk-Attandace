import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { openTicketFile } from "@/lib/server/helpdesk";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser([...HR_ROLES, "employee"]);
    const { id } = await context.params;
    return Response.json(await openTicketFile(actor, id));
  });
}
