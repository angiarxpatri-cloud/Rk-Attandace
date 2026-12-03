import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { recruitmentSummary } from "@/lib/server/recruitment";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await recruitmentSummary());
  });
}
