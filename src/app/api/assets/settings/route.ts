import { HR_ROLES } from "@/types";
import { assetSettingsSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { assetSettings, saveAssetSettings } from "@/lib/server/assets";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await assetSettings());
  });
}

export async function PUT(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveAssetSettings(actor, await readJson(request, assetSettingsSchema)));
  });
}
