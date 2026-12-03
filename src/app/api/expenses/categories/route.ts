import { HR_ROLES } from "@/types";
import { expenseCategorySchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listCategories, saveCategory } from "@/lib/server/expenses";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser([...HR_ROLES, "employee"]);
    return Response.json(await listCategories(actor.role === "employee"));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveCategory(actor, null, await readJson(request, expenseCategorySchema)));
  });
}
