import { HR_ROLES } from "@/types";
import { openingSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listOpenings, saveOpening } from "@/lib/server/recruitment";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json({ items: await listOpenings() });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveOpening(actor, await readJson(request, openingSchema)));
  });
}
