import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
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
    return Response.json(await pairDevice(input.deviceKey));
  });
}

export async function DELETE() {
  return withApi(async () => {
    await requireUser(["kiosk", "hr_admin", "super_admin"]);
    await clearDevice();
    return Response.json({ paired: false });
  });
}
