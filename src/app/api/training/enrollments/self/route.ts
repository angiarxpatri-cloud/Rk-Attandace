import { requireUser } from "@/lib/server/auth";
import { ApiError, readJson, withApi } from "@/lib/server/http";
import { selfEnroll } from "@/lib/server/training";
import { z } from "zod";

const schema = z.object({ courseId: z.string().min(1), clientRequestId: z.string().trim().min(8).max(80) });

export async function POST(request: Request) {
  return withApi(async () => {
    const body = await readJson(request, schema);
    if (!body.courseId) throw new ApiError(400, "Choose a course.");
    return Response.json(await selfEnroll(await requireUser(["employee"]), body.courseId, body.clientRequestId));
  });
}
