import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { openRecruitmentDocument } from "@/lib/server/recruitment";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const { id } = await context.params;
    return Response.json(await openRecruitmentDocument(id));
  });
}
