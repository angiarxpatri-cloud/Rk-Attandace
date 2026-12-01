import { HR_ROLES } from "@/types";
import { salaryStructureSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listStructures, saveStructure } from "@/lib/server/payroll";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json({ items: await listStructures() });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const input = await readJson(request, salaryStructureSchema);
    return Response.json(await saveStructure(actor, "", input));
  });
}
