import { HR_ROLES } from "@/types";
import { offerSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listOffers, saveOffer } from "@/lib/server/recruitment";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json({ items: await listOffers() });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveOffer(actor, await readJson(request, offerSchema)));
  });
}
