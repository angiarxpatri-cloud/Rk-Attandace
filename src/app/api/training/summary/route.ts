import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { trainingSummary } from "@/lib/server/training";

export async function GET(request: Request) {
  return withApi(async () => {
    const url = new URL(request.url);
    return Response.json(await trainingSummary(await requireUser(HR_ROLES), {
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      departmentId: url.searchParams.get("departmentId") || "",
      employeeId: url.searchParams.get("employeeId") || "",
      courseId: url.searchParams.get("courseId") || "",
      status: url.searchParams.get("status") || "",
    }));
  });
}
