import { HR_ROLES } from "@/types";
import { ticketCommentSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { addComment } from "@/lib/server/helpdesk";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser([...HR_ROLES, "employee"]);
    const { id } = await context.params;
    return Response.json(await addComment(actor, id, await readJson(request, ticketCommentSchema)));
  });
}
