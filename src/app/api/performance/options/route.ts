import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { performanceOptions } from "@/lib/server/performance";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await performanceOptions());
  });
}
