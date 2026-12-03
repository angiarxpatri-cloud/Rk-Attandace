import { HR_ROLES } from "@/types";
import { trainingEnrollSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { enrollEmployees, listEnrollments } from "@/lib/server/training";

export async function GET() {
  return withApi(async () => Response.json(await listEnrollments(await requireUser(HR_ROLES))));
}

export async function POST(request: Request) {
  return withApi(async () => Response.json(await enrollEmployees(await requireUser(HR_ROLES), await readJson(request, trainingEnrollSchema))));
}
