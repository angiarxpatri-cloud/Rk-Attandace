import { HR_ROLES } from "@/types";
import { assetCategorySchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listCategories, saveCategory } from "@/lib/server/assets";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await listCategories());
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveCategory(actor, null, await readJson(request, assetCategorySchema)));
  });
}
