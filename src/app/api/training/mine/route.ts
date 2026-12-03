import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { myLearning } from "@/lib/server/training";

export async function GET() {
  return withApi(async () => Response.json(await myLearning(await requireUser(["employee"]))));
}
