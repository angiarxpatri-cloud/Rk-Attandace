import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { departmentSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { deleteDepartment, updateDepartment } from "@/lib/server/people";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    return NextResponse.json(await updateDepartment(actor, id, await readJson(request, departmentSchema.partial())));
  });
}

export async function DELETE(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    await deleteDepartment(actor, id);
    return NextResponse.json({ ok: true });
  });
}
