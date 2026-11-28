import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { clearDevice, pairDevice, pairedDevice } from "@/lib/server/kiosk-device";

export async function GET() {
  return withApi(async () => {
    await requireUser(["kiosk", "hr_admin", "super_admin"]);
    const device = await pairedDevice();
    return NextResponse.json(device ? { paired: true, name: device.name, location: device.location } : { paired: false });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    await requireUser(["kiosk", "hr_admin", "super_admin"]);
    const input = await readJson(request, z.object({ deviceKey: z.string().min(10) }));
    return NextResponse.json(await pairDevice(input.deviceKey));
  });
}

export async function DELETE() {
  return withApi(async () => {
    await requireUser(["kiosk", "hr_admin", "super_admin"]);
    await clearDevice();
    return NextResponse.json({ paired: false });
  });
}
