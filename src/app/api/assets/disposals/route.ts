import { HR_ROLES } from "@/types";
import { disposalSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { saveDisposal } from "@/lib/server/assets";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveDisposal(actor, await readJson(request, disposalSchema)));
  });
}
