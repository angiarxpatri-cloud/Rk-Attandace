import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { payrollExport } from "@/lib/server/expenses";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const period = new URL(request.url).searchParams.get("period") || "";
    const result = await payrollExport(actor, period);
    return new Response(result.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename=expense-payroll-${period || "export"}.csv` } });
  });
}
