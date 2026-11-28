import { NextResponse } from "next/server";
import { leaveDecisionSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { decideLeave } from "@/lib/server/timekeeping";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser();
    const { id } = await context.params;
    return NextResponse.json(await decideLeave(actor, id, await readJson(request, leaveDecisionSchema)));
  });
}
