import { HR_ROLES } from "@/types";
import { assetSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listAssets, saveAsset } from "@/lib/server/assets";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    return Response.json(await listAssets(actor, {
      q: url.searchParams.get("q") || "",
      status: url.searchParams.get("status") || "",
      categoryId: url.searchParams.get("categoryId") || "",
      departmentId: url.searchParams.get("departmentId") || "",
      page: Number(url.searchParams.get("page") || 0),
    }));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveAsset(actor, null, await readJson(request, assetSchema)));
  });
}
