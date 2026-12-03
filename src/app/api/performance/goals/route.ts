import { goalSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listGoals, saveGoal } from "@/lib/server/performance";

const ROLES = ["super_admin", "hr_admin", "employee"] as const;

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser([...ROLES]);
    const url = new URL(request.url);
    return Response.json(await listGoals(actor, { employeeId: url.searchParams.get("employeeId") || "", cycleId: url.searchParams.get("cycleId") || "" }));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser([...ROLES]);
    return Response.json(await saveGoal(actor, null, await readJson(request, goalSchema)));
  });
}
