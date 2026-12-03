import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { listReviews } from "@/lib/server/performance";

const ROLES = ["super_admin", "hr_admin", "employee"] as const;

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser([...ROLES]);
    const scope = new URL(request.url).searchParams.get("scope") || "mine";
    return Response.json(await listReviews(actor, scope));
  });
}
