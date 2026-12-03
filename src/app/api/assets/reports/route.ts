import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { assetReport } from "@/lib/server/assets";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const url = new URL(request.url);
    const report = await assetReport(actor, {
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      departmentId: url.searchParams.get("departmentId") || "",
      categoryId: url.searchParams.get("categoryId") || "",
      status: url.searchParams.get("status") || "",
      vendorId: url.searchParams.get("vendorId") || "",
      format: url.searchParams.get("format") || "",
    });
    if ("csv" in report && report.csv) {
      return new Response(report.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"assets.csv\"" } });
    }
    return Response.json(report);
  });
}
