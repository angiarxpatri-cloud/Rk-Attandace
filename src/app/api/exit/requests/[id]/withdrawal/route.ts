import { HR_ROLES } from "@/types";
import { withdrawalDecisionSchema, withdrawalSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { decideWithdrawal, requestWithdrawal } from "@/lib/server/exit";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    const body = await readJson(request, withdrawalSchema);
    return Response.json(await requestWithdrawal(await requireUser(["employee"]), id, body.reason));
  });
}

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await decideWithdrawal(await requireUser(HR_ROLES), id, await readJson(request, withdrawalDecisionSchema)));
  });
}
