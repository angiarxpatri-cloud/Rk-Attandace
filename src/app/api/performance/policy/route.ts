import { HR_ROLES } from "@/types";
import { performancePolicySchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { getPolicy, savePolicy } from "@/lib/server/performance";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await getPolicy());
  });
}

export async function PUT(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await savePolicy(actor, await readJson(request, performancePolicySchema)));
  });
}
