import { changeOwnPassword } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { ownPasswordSchema } from "@/lib/validators";

export async function POST(request: Request) {
  return withApi(async () => {
    const input = await readJson(request, ownPasswordSchema);
    await changeOwnPassword(input.currentPassword, input.newPassword);
    return Response.json({ ok: true });
  });
}
