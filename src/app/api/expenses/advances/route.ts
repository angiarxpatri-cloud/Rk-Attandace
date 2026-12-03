import { HR_ROLES } from "@/types";
import { travelAdvanceSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listAdvances, saveAdvance } from "@/lib/server/expenses";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser([...HR_ROLES, "employee"]);
    return Response.json(await listAdvances(actor));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    return Response.json(await saveAdvance(actor, await readJson(request, travelAdvanceSchema)));
  });
}
