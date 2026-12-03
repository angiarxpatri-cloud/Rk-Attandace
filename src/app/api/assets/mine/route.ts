import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { myAssets } from "@/lib/server/assets";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    return Response.json(await myAssets(actor));
  });
}
