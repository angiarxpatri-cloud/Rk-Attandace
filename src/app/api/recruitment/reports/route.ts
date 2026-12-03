import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { recruitmentReport } from "@/lib/server/recruitment";

export async function GET(request: Request) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const url = new URL(request.url);
    const report = await recruitmentReport(url);
    if (url.searchParams.get("format") === "csv") {
      return new Response(`\uFEFF${report.csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=\"recruitment.csv\"" } });
    }
    const body: { csv?: string } = { ...report };
    delete body.csv;
    return Response.json(body);
  });
}
