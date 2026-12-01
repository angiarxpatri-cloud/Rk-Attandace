import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { dashboardSummary } from "@/lib/server/insights";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    return Response.json(await dashboardSummary(actor, url.searchParams.get("date"), url.searchParams.get("departmentId") || ""));
  });
}
