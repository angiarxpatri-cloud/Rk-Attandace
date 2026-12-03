import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { myResignations } from "@/lib/server/exit";

export async function GET() {
  return withApi(async () => Response.json(await myResignations(await requireUser(["employee"]))));
}
