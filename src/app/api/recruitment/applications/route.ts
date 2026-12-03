import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { listApplications } from "@/lib/server/recruitment";

export async function GET(request: Request) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await listApplications(new URL(request.url)));
  });
}
