import { requireUser } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";
import { getSalaryProfile } from "@/lib/server/payroll";

type Context = { params: Promise<{ employeeId: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser();
    if (actor.role === "kiosk") throw new ApiError(403, "Kiosk accounts cannot view salary.");
    const { employeeId } = await context.params;
    return Response.json(await getSalaryProfile(actor, employeeId));
  });
}
