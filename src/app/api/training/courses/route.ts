import { HR_ROLES } from "@/types";
import { trainingCourseSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listCourses, saveCourse } from "@/lib/server/training";

export async function GET() {
  return withApi(async () => Response.json(await listCourses(await requireUser([...HR_ROLES, "employee"]))));
}

export async function POST(request: Request) {
  return withApi(async () => Response.json(await saveCourse(await requireUser(HR_ROLES), null, await readJson(request, trainingCourseSchema))));
}
