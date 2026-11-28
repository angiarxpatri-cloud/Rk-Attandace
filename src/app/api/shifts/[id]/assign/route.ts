import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { assignShiftSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { assignShift } from "@/lib/server/people";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    const input = await readJson(request, assignShiftSchema);
    await assignShift(actor, id, input.employeeIds);
    return NextResponse.json({ ok: true });
  });
}
