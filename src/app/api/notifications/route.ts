import { notificationPatchSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listNotifications, markNotifications } from "@/lib/server/notify";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser();
    return Response.json(await listNotifications(actor.uid));
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requireUser();
    return Response.json(await markNotifications(actor.uid, await readJson(request, notificationPatchSchema)));
  });
}
