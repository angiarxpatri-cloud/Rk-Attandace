import { requireUser } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";
import { ownPayslips, payrollPreview } from "@/lib/server/payroll";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser();
    if (actor.role === "kiosk") throw new ApiError(403, "Kiosk accounts cannot view payslips.");
    if (actor.role === "employee") return Response.json({ items: await ownPayslips(actor) });
    const period = new URL(request.url).searchParams.get("period") || "";
    const preview = await payrollPreview(actor, period);
    return Response.json({ items: preview.records.filter((item) => item.status === "FINALIZED" || item.status === "PAID") });
  });
}
