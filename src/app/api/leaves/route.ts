import { leaveSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { ApiError, readJson, withApi } from "@/lib/server/http";
import { applyLeave, listLeaves } from "@/lib/server/timekeeping";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser();
    if (actor.role === "kiosk") throw new ApiError(403, "Kiosk accounts cannot review leave.");
    return Response.json(await listLeaves(actor, new URL(request.url)));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["employee", "hr_admin", "super_admin"]);
    return Response.json(await applyLeave(actor, await readJson(request, leaveSchema)));
  });
}
