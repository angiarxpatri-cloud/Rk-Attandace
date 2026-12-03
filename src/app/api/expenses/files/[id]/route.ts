import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { openReceipt, removeReceipt } from "@/lib/server/expenses";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser([...HR_ROLES, "employee"]);
    const { id } = await context.params;
    return Response.json(await openReceipt(actor, id));
  });
}

export async function DELETE(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    const { id } = await context.params;
    return Response.json(await removeReceipt(actor, id));
  });
}
