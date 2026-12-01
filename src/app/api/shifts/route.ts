import { HR_ROLES } from "@/types";
import { shiftSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { createShift, shiftOverview } from "@/lib/server/people";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await shiftOverview());
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await createShift(actor, await readJson(request, shiftSchema)));
  });
}
