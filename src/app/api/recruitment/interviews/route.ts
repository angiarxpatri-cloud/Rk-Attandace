import { HR_ROLES } from "@/types";
import { interviewSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listInterviews, saveInterview } from "@/lib/server/recruitment";

export async function GET(request: Request) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json({ items: await listInterviews(new URL(request.url)) });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveInterview(actor, await readJson(request, interviewSchema)));
  });
}
