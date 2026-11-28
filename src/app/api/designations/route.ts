import { HR_ROLES } from "@/types";
import { designationSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { createDesignation } from "@/lib/server/people";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await createDesignation(actor, await readJson(request, designationSchema)));
  });
}
