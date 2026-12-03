import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { myAllocatedAssets, myTickets } from "@/lib/server/helpdesk";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    const [tickets, assets] = await Promise.all([myTickets(actor), myAllocatedAssets(actor)]);
    return Response.json({ ...tickets, assets: assets.items });
  });
}
