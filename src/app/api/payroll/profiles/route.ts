import { HR_ROLES } from "@/types";
import { salaryAssignSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { assignSalary } from "@/lib/server/payroll";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    await assignSalary(actor, await readJson(request, salaryAssignSchema));
    return Response.json({ ok: true });
  });
}
