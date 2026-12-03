import { HR_ROLES } from "@/types";
import { slaPolicySchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listSla, saveSla } from "@/lib/server/helpdesk";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await listSla());
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveSla(actor, null, await readJson(request, slaPolicySchema)));
  });
}
