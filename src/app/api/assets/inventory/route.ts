import { HR_ROLES } from "@/types";
import { inventoryItemSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { listInventory, saveInventoryItem } from "@/lib/server/assets";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return Response.json(await listInventory());
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await saveInventoryItem(actor, await readJson(request, inventoryItemSchema)));
  });
}
