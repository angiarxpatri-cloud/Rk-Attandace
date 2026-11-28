import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { settingsSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { getSettings, settingsPayload, updateSettings } from "@/lib/server/settings";

export async function GET() {
  return withApi(async () => {
    await requireUser();
    return NextResponse.json(settingsPayload(await getSettings()));
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return NextResponse.json(await updateSettings(actor, await readJson(request, settingsSchema)));
  });
}
