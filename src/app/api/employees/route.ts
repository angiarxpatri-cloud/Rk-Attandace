import { HR_ROLES } from "@/types";
import { employeeSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { createEmployee, listEmployees } from "@/lib/server/people";

export async function GET(request: Request) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await listEmployees(new URL(request.url)));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const input = await readJson(request, employeeSchema);
    return Response.json(await createEmployee(actor, input));
  });
}
