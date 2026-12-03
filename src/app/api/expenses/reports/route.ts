import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { expenseReport } from "@/lib/server/expenses";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    const result = await expenseReport(actor, {
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      departmentId: url.searchParams.get("departmentId") || "",
      employeeId: url.searchParams.get("employeeId") || "",
      categoryId: url.searchParams.get("categoryId") || "",
      status: url.searchParams.get("status") || "",
      paymentStatus: url.searchParams.get("paymentStatus") || "",
      format: url.searchParams.get("format") || "",
    });
    if ("csv" in result) return new Response(result.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=expenses.csv" } });
    return Response.json(result);
  });
}
