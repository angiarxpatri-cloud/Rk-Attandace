import { HR_ROLES } from "@/types";
import { payrollPolicySchema, statutorySchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { ApiError } from "@/lib/server/http";
import { getPayrollPolicy, listStatutory, savePayrollPolicy, saveStatutory } from "@/lib/server/payroll";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json({ policy: await getPayrollPolicy(), statutory: await listStatutory() });
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json({ policy: await savePayrollPolicy(actor, await readJson(request, payrollPolicySchema)) });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const body = await request.json() as { id?: string };
    const parsed = statutorySchema.safeParse(body);
    if (!parsed.success) throw new ApiError(400, parsed.error.issues[0]?.message ?? "Check the statutory fields.");
    return Response.json(await saveStatutory(actor, body.id || "", parsed.data));
  });
}
