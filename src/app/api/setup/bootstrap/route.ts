import { bootstrapSchema } from "@/lib/validators";
import { readJson, withApi } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { bootstrapWorkspace } from "@/lib/server/settings";

export async function POST(request: Request) {
  return withApi(async () => {
    rateLimit("setup:bootstrap", 8, 15 * 60_000);
    const input = await readJson(request, bootstrapSchema);
    const result = await bootstrapWorkspace(input);
    return Response.json(result);
  });
}
