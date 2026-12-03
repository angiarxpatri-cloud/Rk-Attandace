import { HR_ROLES } from "@/types";
import { exitSettingsSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { exitSettings, saveExitSettings } from "@/lib/server/exit";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await exitSettings());
  });
}

export async function PUT(request: Request) {
  return withApi(async () => Response.json(await saveExitSettings(await requireUser(HR_ROLES), await readJson(request, exitSettingsSchema))));
}
