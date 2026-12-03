import { HR_ROLES } from "@/types";
import { cycleSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listCycles, saveCycle } from "@/lib/server/performance";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await listCycles());
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveCycle(actor, null, await readJson(request, cycleSchema)));
  });
}
