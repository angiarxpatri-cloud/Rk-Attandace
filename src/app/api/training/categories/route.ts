import { HR_ROLES } from "@/types";
import { trainingCategorySchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listCategories, saveCategory } from "@/lib/server/training";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser([...HR_ROLES, "employee"]);
    return Response.json(await listCategories(actor.role === "employee"));
  });
}

export async function POST(request: Request) {
  return withApi(async () => Response.json(await saveCategory(await requireUser(HR_ROLES), null, await readJson(request, trainingCategorySchema))));
}
