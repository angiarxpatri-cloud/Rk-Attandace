import { HR_ROLES } from "@/types";
import { settlementPaySchema, settlementSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { approveSettlement, paySettlement, saveSettlement } from "@/lib/server/exit";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    const actor = await requireUser(HR_ROLES);
    const action = new URL(request.url).searchParams.get("action");
    if (action === "approve") return Response.json(await approveSettlement(actor, id));
    if (action === "pay") return Response.json(await paySettlement(actor, id, await readJson(request, settlementPaySchema)));
    return Response.json(await saveSettlement(actor, id, await readJson(request, settlementSchema)));
  });
}
