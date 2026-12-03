import { HR_ROLES } from "@/types";
import { noticeAdjustSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { adjustNotice, startNotice } from "@/lib/server/exit";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    if (url.searchParams.get("start") === "1") return Response.json(await startNotice(actor, id));
    return Response.json(await adjustNotice(actor, id, await readJson(request, noticeAdjustSchema)));
  });
}
