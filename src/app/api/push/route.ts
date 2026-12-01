import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { removePushToken, savePushToken, setPushEnabled } from "@/lib/server/push";

const tokenSchema = z.object({ token: z.string().trim().min(20).max(4096) });
const preferenceSchema = z.object({ enabled: z.boolean() });

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser();
    const body = await readJson(request, tokenSchema);
    return Response.json(await savePushToken(actor.uid, body.token));
  });
}

export async function DELETE(request: Request) {
  return withApi(async () => {
    const actor = await requireUser();
    const body = await readJson(request, tokenSchema);
    await removePushToken(actor.uid, body.token);
    return Response.json({ ok: true });
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requireUser();
    const body = await readJson(request, preferenceSchema);
    await setPushEnabled(actor.uid, body.enabled);
    return Response.json({ enabled: body.enabled });
  });
}
