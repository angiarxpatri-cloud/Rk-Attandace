import { HR_ROLES } from "@/types";
import { resignationSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listResignations, saveResignation } from "@/lib/server/exit";

export async function GET() {
  return withApi(async () => Response.json(await listResignations(await requireUser(HR_ROLES))));
}

export async function POST(request: Request) {
  return withApi(async () => Response.json(await saveResignation(await requireUser(["employee"]), null, await readJson(request, resignationSchema))));
}
