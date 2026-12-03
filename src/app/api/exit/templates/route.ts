import { HR_ROLES } from "@/types";
import { clearanceTemplateSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listTemplates, saveTemplate } from "@/lib/server/exit";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await listTemplates());
  });
}

export async function POST(request: Request) {
  return withApi(async () => Response.json(await saveTemplate(await requireUser(HR_ROLES), null, await readJson(request, clearanceTemplateSchema))));
}
