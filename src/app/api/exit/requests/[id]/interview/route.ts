import { HR_ROLES } from "@/types";
import { exitInterviewSchema, interviewAnswersSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { saveInterview, saveInterviewAnswers } from "@/lib/server/exit";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await saveInterview(await requireUser(HR_ROLES), id, await readJson(request, exitInterviewSchema)));
  });
}

export async function PUT(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    const body = await readJson(request, interviewAnswersSchema);
    return Response.json(await saveInterviewAnswers(await requireUser(["employee"]), id, body.answers));
  });
}
