import { HR_ROLES } from "@/types";
import { helpdeskSettingsSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { helpdeskSettings, saveHelpdeskSettings } from "@/lib/server/helpdesk";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await helpdeskSettings());
  });
}

export async function PUT(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveHelpdeskSettings(actor, await readJson(request, helpdeskSettingsSchema)));
  });
}
