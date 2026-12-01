import { HR_ROLES } from "@/types";
import { companyAnalytics } from "@/lib/server/analytics";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";

export async function GET(request: Request) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await companyAnalytics(new URL(request.url)));
  });
}
