import { NextResponse } from "next/server";
import { z } from "zod";
import { HR_ROLES } from "@/types";
import { announcementBaseSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { updateAnnouncement } from "@/lib/server/people";

const patchSchema = announcementBaseSchema.partial().extend({ active: z.boolean().optional() });
type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    await updateAnnouncement(actor, id, await readJson(request, patchSchema));
    return NextResponse.json({ ok: true });
  });
}
