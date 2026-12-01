import { HR_ROLES } from "@/types";
import { announcementPatchSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { deleteAnnouncement, updateAnnouncement } from "@/lib/server/people";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    await updateAnnouncement(actor, id, await readJson(request, announcementPatchSchema));
    return Response.json({ ok: true });
  });
}

export async function DELETE(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    await deleteAnnouncement(actor, id);
    return Response.json({ ok: true });
  });
}
