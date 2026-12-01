import { requireUser } from "@/lib/server/auth";
import { ApiError, readJson, withApi } from "@/lib/server/http";
import { listLeaveTypes, saveLeaveType } from "@/lib/server/policies";
import { leaveTypeSchema } from "@/lib/validators";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin", "employee"]);
    if (actor.role === "kiosk") throw new ApiError(403, "Kiosk accounts cannot view leave types.");
    return Response.json({ items: await listLeaveTypes() });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin"]);
    const input = await readJson(request, leaveTypeSchema);
    return Response.json({ item: await saveLeaveType(actor, "", input) });
  });
}
