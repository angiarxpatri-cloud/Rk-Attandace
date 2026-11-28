import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { designationSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { deleteDesignation, updateDesignation } from "@/lib/server/people";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return NextResponse.json(await updateDesignation(actor, id, await readJson(request, designationSchema.partial())));
  });
}

export async function DELETE(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    await deleteDesignation(actor, id);
    return NextResponse.json({ ok: true });
  });
}
