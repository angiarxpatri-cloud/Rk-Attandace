import { developmentPlanSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listPlans, savePlan } from "@/lib/server/performance";

const ROLES = ["super_admin", "hr_admin", "employee"] as const;

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser([...ROLES]);
    return Response.json(await listPlans(actor));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser([...ROLES]);
    return Response.json(await savePlan(actor, null, await readJson(request, developmentPlanSchema)));
  });
}
