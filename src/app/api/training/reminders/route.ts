import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { sendTrainingReminders } from "@/lib/server/training";

export async function POST() {
  return withApi(async () => Response.json(await sendTrainingReminders(await requireUser(HR_ROLES))));
}
