import { HR_ROLES } from "@/types";
import { assetReturnSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { returnAsset } from "@/lib/server/assets";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await returnAsset(actor, await readJson(request, assetReturnSchema)));
  });
}
