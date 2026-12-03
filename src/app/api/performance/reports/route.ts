import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { performanceReport } from "@/lib/server/performance";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    const report = await performanceReport(actor, {
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      departmentId: url.searchParams.get("departmentId") || "",
      designationId: url.searchParams.get("designationId") || "",
      cycleId: url.searchParams.get("cycleId") || "",
      managerId: url.searchParams.get("managerId") || "",
      format: url.searchParams.get("format") || "",
    });
    if ("csv" in report && report.csv) {
      return new Response(report.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"performance.csv\"" } });
    }
    return Response.json(report);
  });
}
