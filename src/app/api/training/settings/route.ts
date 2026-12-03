import { HR_ROLES } from "@/types";
import { trainingSettingsSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { saveTrainingSettings, trainingSettings } from "@/lib/server/training";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await trainingSettings());
  });
}

export async function PUT(request: Request) {
  return withApi(async () => Response.json(await saveTrainingSettings(await requireUser(HR_ROLES), await readJson(request, trainingSettingsSchema))));
}
