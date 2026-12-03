import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { addStandardClearance } from "@/lib/server/exit";

export async function POST() {
  return withApi(async () => Response.json(await addStandardClearance(await requireUser(HR_ROLES))));
}
