import { HR_ROLES } from "@/types";
import { passwordSchema } from "@/lib/validators";
import { requireRole } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { ApiError } from "@/lib/server/http";
import { resetPassword, temporaryPassword } from "@/lib/server/people";
import { getSettings } from "@/lib/server/settings";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireRole(HR_ROLES);
    const { id } = await context.params;
    const input = await readJson(request, passwordSchema);
    const settings = await getSettings();
    const password = input.password ?? temporaryPassword();
    if (password.length < settings.passwordMinLength) throw new ApiError(400, `Passwords must be at least ${settings.passwordMinLength} characters.`);
    await resetPassword(actor, id, password);
    return Response.json({ ok: true, ...(input.generate ? { temporaryPassword: password } : {}) });
  });
}
