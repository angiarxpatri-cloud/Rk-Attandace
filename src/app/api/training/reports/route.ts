import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { trainingReport } from "@/lib/server/training";

export async function GET(request: Request) {
  return withApi(async () => {
    const url = new URL(request.url);
    const result = await trainingReport(await requireUser(HR_ROLES), url.searchParams.get("format") || "", {
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      departmentId: url.searchParams.get("departmentId") || "",
      employeeId: url.searchParams.get("employeeId") || "",
      courseId: url.searchParams.get("courseId") || "",
      status: url.searchParams.get("status") || "",
    });
    if ("csv" in result) return new Response(result.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=training.csv" } });
    return Response.json(result);
  });
}
