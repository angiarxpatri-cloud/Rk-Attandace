import { HR_ROLES } from "@/types";
import { payrollAdjustSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { adjustPayroll } from "@/lib/server/payroll";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    await adjustPayroll(actor, id, await readJson(request, payrollAdjustSchema));
    return Response.json({ ok: true });
  });
}
