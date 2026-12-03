import { withApi } from "@/lib/server/http";
import { publicOpenings } from "@/lib/server/recruitment";

export async function GET(request: Request) {
  return withApi(async () => Response.json(await publicOpenings(new URL(request.url))));
}
