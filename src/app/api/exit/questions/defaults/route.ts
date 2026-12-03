import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { addStandardQuestions } from "@/lib/server/exit";

export async function POST() {
  return withApi(async () => Response.json(await addStandardQuestions(await requireUser(HR_ROLES))));
}
