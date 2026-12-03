import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { sendExitReminders } from "@/lib/server/exit";

export async function POST() {
  return withApi(async () => Response.json(await sendExitReminders(await requireUser(HR_ROLES))));
}
