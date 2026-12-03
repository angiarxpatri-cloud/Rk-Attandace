import { HR_ROLES } from "@/types";
import { trainingCourseSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { getCourse, saveCourse } from "@/lib/server/training";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await getCourse(await requireUser([...HR_ROLES, "employee"]), id));
  });
}

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    return Response.json(await saveCourse(await requireUser(HR_ROLES), id, await readJson(request, trainingCourseSchema)));
  });
}
