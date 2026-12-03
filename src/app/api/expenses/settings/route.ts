import { HR_ROLES } from "@/types";
import { expenseSettingsSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { expenseSettings, saveExpenseSettings } from "@/lib/server/expenses";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await expenseSettings());
  });
}

export async function PUT(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveExpenseSettings(actor, await readJson(request, expenseSettingsSchema)));
  });
}
