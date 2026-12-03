import { HR_ROLES } from "@/types";
import { licenseSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listLicenses, saveLicense } from "@/lib/server/assets";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await listLicenses(actor));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveLicense(actor, await readJson(request, licenseSchema)));
  });
}
