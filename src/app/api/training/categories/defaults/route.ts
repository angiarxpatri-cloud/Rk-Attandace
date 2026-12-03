import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { addStandardCategories } from "@/lib/server/training";

export async function POST() {
  return withApi(async () => Response.json(await addStandardCategories(await requireUser(HR_ROLES))));
}
