import { NextResponse } from "next/server";
import { userPatchSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { updateUser } from "@/lib/server/people";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin"]);
    const { id } = await context.params;
    await updateUser(actor, id, await readJson(request, userPatchSchema));
    return NextResponse.json({ ok: true });
  });
}
