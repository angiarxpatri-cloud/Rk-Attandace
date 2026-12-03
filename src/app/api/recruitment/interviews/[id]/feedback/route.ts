import { HR_ROLES } from "@/types";
import { feedbackSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { submitFeedback } from "@/lib/server/recruitment";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await submitFeedback(actor, id, await readJson(request, feedbackSchema)));
  });
}
