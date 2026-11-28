import { NextResponse } from "next/server";
import { kioskPunchSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { readDeviceKey } from "@/lib/server/kiosk-device";
import { rateLimit } from "@/lib/server/rate-limit";
import { punchKiosk } from "@/lib/server/timekeeping";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["kiosk", "hr_admin", "super_admin"]);
    const body = await readJson(request, kioskPunchSchema);
    const deviceKey = await readDeviceKey(body.deviceKey);
    rateLimit(`punch:${deviceKey.slice(0, 16)}`, 10, 60_000);
    return NextResponse.json(await punchKiosk(actor, { ...body, deviceKey }));
  });
}
