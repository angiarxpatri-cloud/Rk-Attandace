import { HR_ROLES } from "@/types";
import { assetVendorSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listVendors, saveVendor } from "@/lib/server/assets";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await listVendors());
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveVendor(actor, await readJson(request, assetVendorSchema)));
  });
}
