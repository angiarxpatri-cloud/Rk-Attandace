import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { passwordSchema } from "@/lib/validators";
import { requireRole } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { resetPassword, temporaryPassword } from "@/lib/server/people";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireRole(HR_ROLES);
    const { id } = await context.params;
    const input = await readJson(request, passwordSchema);
    const password = input.password ?? temporaryPassword();
    await resetPassword(actor, id, password);
    return NextResponse.json({ ok: true, ...(input.generate ? { temporaryPassword: password } : {}) });
  });
}
