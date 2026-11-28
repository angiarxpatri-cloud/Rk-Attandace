import { HR_ROLES } from "@/types";
import { employeePatchSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { getEmployeeBundle, removeEmployee, updateEmployee } from "@/lib/server/people";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser();
    const { id } = await context.params;
    return Response.json(await getEmployeeBundle(actor, id));
  });
}

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    const input = await readJson(request, employeePatchSchema);
    return Response.json(await updateEmployee(actor, id, input));
  });
}

export async function DELETE(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin"]);
    const { id } = await context.params;
    await removeEmployee(actor, id);
    return Response.json({ ok: true });
  });
}
