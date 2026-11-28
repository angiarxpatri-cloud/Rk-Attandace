import { NextResponse } from "next/server";
import { z } from "zod";
import { deviceSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { createDevice, listDevices, setDeviceActive } from "@/lib/server/settings";

export async function GET() {
  return withApi(async () => {
    await requireUser(["super_admin", "hr_admin"]);
    return NextResponse.json({ items: await listDevices() });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin"]);
    return NextResponse.json(await createDevice(actor, await readJson(request, deviceSchema)));
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin"]);
    const input = await readJson(request, z.object({ id: z.string().min(1), active: z.boolean() }));
    await setDeviceActive(actor, input.id, input.active);
    return NextResponse.json({ ok: true });
  });
}
