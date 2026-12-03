import { trainingRecommendationSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listTraining, saveTraining } from "@/lib/server/performance";

const ROLES = ["super_admin", "hr_admin", "employee"] as const;

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser([...ROLES]);
    return Response.json(await listTraining(actor));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser([...ROLES]);
    return Response.json(await saveTraining(actor, await readJson(request, trainingRecommendationSchema)));
  });
}
