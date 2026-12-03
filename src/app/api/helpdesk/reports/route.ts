import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { helpdeskReport } from "@/lib/server/helpdesk";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    const result = await helpdeskReport(actor, {
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      departmentId: url.searchParams.get("departmentId") || "",
      categoryId: url.searchParams.get("categoryId") || "",
      priority: url.searchParams.get("priority") || "",
      status: url.searchParams.get("status") || "",
      assigneeId: url.searchParams.get("assigneeId") || "",
      format: url.searchParams.get("format") || "",
    });
    if ("csv" in result) return new Response(result.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=helpdesk.csv" } });
    return Response.json(result);
  });
}
