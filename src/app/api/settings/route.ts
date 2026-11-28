import { NextResponse } from "next/server";
import { settingsSchema } from "@/lib/validators";
import { requireAuth, requireRole } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { getSettings, settingsPayload, updateSettings } from "@/lib/server/settings";

export async function GET() {
  return withApi(async () => {
    await requireAuth();
    return NextResponse.json(settingsPayload(await getSettings()));
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requireRole(["super_admin"]);
    return NextResponse.json(await updateSettings(actor, await readJson(request, settingsSchema)));
  });
}
