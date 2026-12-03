import { HR_ROLES } from "@/types";
import { trainingAssessmentSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { ApiError, readJson, withApi } from "@/lib/server/http";
import { adminDb } from "@/lib/firebase/admin";
import { saveAssessment } from "@/lib/server/training";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const { id } = await context.params;
    const snap = await adminDb().collection("trainingAssessments").doc(id).get();
    if (!snap.exists) throw new ApiError(404, "Assessment was not found.");
    return Response.json(await saveAssessment(await requireUser(HR_ROLES), String(snap.data()?.courseId ?? ""), id, await readJson(request, trainingAssessmentSchema)));
  });
}
