import { HR_ROLES } from "@/types";
import { allocationSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { allocateAsset, listAllocations } from "@/lib/server/assets";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await listAllocations(actor, new URL(request.url).searchParams.get("employeeId") || ""));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await allocateAsset(actor, await readJson(request, allocationSchema)));
  });
}
