import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { recruitmentTeam } from "@/lib/server/recruitment";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json({ items: await recruitmentTeam() });
  });
}
