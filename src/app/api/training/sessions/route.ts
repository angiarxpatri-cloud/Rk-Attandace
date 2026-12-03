import { HR_ROLES } from "@/types";
import { trainingSessionSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listSessions, saveSession } from "@/lib/server/training";

export async function GET() {
  return withApi(async () => Response.json(await listSessions(await requireUser([...HR_ROLES, "employee"]))));
}

export async function POST(request: Request) {
  return withApi(async () => Response.json(await saveSession(await requireUser(HR_ROLES), null, await readJson(request, trainingSessionSchema))));
}
