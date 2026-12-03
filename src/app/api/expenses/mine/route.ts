import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { myClaims } from "@/lib/server/expenses";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    return Response.json(await myClaims(actor));
  });
}
