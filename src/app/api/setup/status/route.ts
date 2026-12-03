import { adminConfigured } from "@/lib/firebase/admin";
import { PASSWORD_CREATE_MIN } from "@/lib/content-security";
import { withApi } from "@/lib/server/http";
import { getSettings, setupStatus } from "@/lib/server/settings";

export async function GET() {
  return withApi(async () => {
    if (!adminConfigured()) {
      return Response.json({ needsSetup: false, adminConfigured: false, passwordMinLength: PASSWORD_CREATE_MIN });
    }
    const status = await setupStatus();
    const settings = await getSettings().catch(() => null);
    return Response.json({ ...status, adminConfigured: true, passwordMinLength: settings?.passwordMinLength ?? PASSWORD_CREATE_MIN });
  });
}
