import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { addStandardCategories } from "@/lib/server/expenses";

export async function POST() {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await addStandardCategories(actor));
  });
}
