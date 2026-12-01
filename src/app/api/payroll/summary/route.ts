import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { payrollSummary } from "@/lib/server/payroll";
import { getSettings } from "@/lib/server/settings";
import { companyToday } from "@/lib/time";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const settings = await getSettings();
    const period = new URL(request.url).searchParams.get("period") || companyToday(settings.timezone).slice(0, 7);
    return Response.json(await payrollSummary(actor, period));
  });
}
