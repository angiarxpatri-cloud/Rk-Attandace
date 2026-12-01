import { settingsSchema } from "@/lib/validators";
import { requireRole, requireUser } from "@/lib/server/auth";
import { ApiError } from "@/lib/server/http";
import { readJson, withApi } from "@/lib/server/http";
import { getSettings, settingsPayload, updateSettings } from "@/lib/server/settings";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser();
    if (!["super_admin", "hr_admin", "employee", "kiosk"].includes(actor.role)) throw new ApiError(403, "You cannot view company settings.");
    return Response.json(settingsPayload(await getSettings(), actor.role));
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requireRole(["super_admin"]);
    return Response.json(await updateSettings(actor, await readJson(request, settingsSchema)));
  });
}
