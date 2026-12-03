import { HR_ROLES } from "@/types";
import { articleSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { getArticle, saveArticle } from "@/lib/server/helpdesk";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser([...HR_ROLES, "employee"]);
    const { id } = await context.params;
    return Response.json(await getArticle(actor, id));
  });
}

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await saveArticle(actor, id, await readJson(request, articleSchema)));
  });
}
