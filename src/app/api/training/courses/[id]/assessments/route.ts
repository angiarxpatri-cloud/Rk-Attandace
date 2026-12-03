import { HR_ROLES } from "@/types";
import { trainingAssessmentSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { saveAssessment } from "@/lib/server/training";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await saveAssessment(await requireUser(HR_ROLES), id, null, await readJson(request, trainingAssessmentSchema)));
  });
}
