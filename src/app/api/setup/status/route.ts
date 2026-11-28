import { adminConfigured } from "@/lib/firebase/admin";
import { withApi } from "@/lib/server/http";
import { setupStatus } from "@/lib/server/settings";

export async function GET() {
  return withApi(async () => {
    if (!adminConfigured()) {
      return Response.json({ needsSetup: false, adminConfigured: false });
    }
    const status = await setupStatus();
    return Response.json({ ...status, adminConfigured: true });
  });
}
