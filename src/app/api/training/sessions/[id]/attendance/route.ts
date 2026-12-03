import { HR_ROLES } from "@/types";
import { trainingAttendanceSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { recordAttendance } from "@/lib/server/training";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await recordAttendance(await requireUser(HR_ROLES), id, await readJson(request, trainingAttendanceSchema)));
  });
}
