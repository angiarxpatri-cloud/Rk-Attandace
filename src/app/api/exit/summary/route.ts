import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { exitSummary } from "@/lib/server/exit";

export async function GET(request: Request) {
  return withApi(async () => {
    const url = new URL(request.url);
    return Response.json(await exitSummary(await requireUser(HR_ROLES), {
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      departmentId: url.searchParams.get("departmentId") || "",
      designationId: url.searchParams.get("designationId") || "",
      employeeId: url.searchParams.get("employeeId") || "",
      status: url.searchParams.get("status") || "",
      notice: url.searchParams.get("notice") || "",
      clearance: url.searchParams.get("clearance") || "",
      settlement: url.searchParams.get("settlement") || "",
    }));
  });
}
