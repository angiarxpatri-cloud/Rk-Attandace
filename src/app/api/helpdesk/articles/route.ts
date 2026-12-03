import { HR_ROLES } from "@/types";
import { articleSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listArticles, saveArticle } from "@/lib/server/helpdesk";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser([...HR_ROLES, "employee"]);
    const url = new URL(request.url);
    return Response.json(await listArticles(actor, url.searchParams.get("q") || ""));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveArticle(actor, null, await readJson(request, articleSchema)));
  });
}
