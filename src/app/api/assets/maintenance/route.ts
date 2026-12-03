import { HR_ROLES } from "@/types";
import { maintenanceSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listMaintenance, saveMaintenance } from "@/lib/server/assets";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await listMaintenance());
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveMaintenance(actor, null, await readJson(request, maintenanceSchema)));
  });
}
