import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { ApiError, readJson, withApi } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { normalizeDeviceKey } from "@/lib/kiosk-flow";
import { clearDevice, pairDevice, pairedDevice } from "@/lib/server/kiosk-device";

export async function GET() {
  return withApi(async () => {
    await requireUser(["kiosk", "hr_admin", "super_admin"]);
    const device = await pairedDevice();
    return Response.json(device ? { paired: true, name: device.name, location: device.location } : { paired: false });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    await requireUser(["kiosk", "hr_admin", "super_admin"]);
    rateLimit("kiosk:pair", 20, 10 * 60_000);
    const input = await readJson(request, z.object({ deviceKey: z.string().min(10) }));
    const deviceKey = normalizeDeviceKey(input.deviceKey);
    if (!deviceKey.startsWith("kiosk_")) {
      throw new ApiError(400, "Paste the key that starts with kiosk_. The short terminal id on the Kiosk devices page is not the key. If that key is gone, register the terminal again.");
    }
    return Response.json(await pairDevice(deviceKey));
  });
}

export async function DELETE() {
  return withApi(async () => {
    await requireUser(["kiosk", "hr_admin", "super_admin"]);
    await clearDevice();
    return Response.json({ paired: false });
  });
}
