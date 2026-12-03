import { HR_ROLES } from "@/types";
import { trainingCategorySchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { saveCategory } from "@/lib/server/training";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await saveCategory(await requireUser(HR_ROLES), id, await readJson(request, trainingCategorySchema)));
  });
}
