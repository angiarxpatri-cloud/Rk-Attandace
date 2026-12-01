import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { saveLeaveType } from "@/lib/server/policies";
import { leaveTypeSchema } from "@/lib/validators";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin"]);
    const { id } = await context.params;
    const input = await readJson(request, leaveTypeSchema);
    return Response.json({ item: await saveLeaveType(actor, id, input) });
  });
}
