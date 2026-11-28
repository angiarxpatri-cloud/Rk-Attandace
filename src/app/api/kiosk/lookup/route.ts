import { NextResponse } from "next/server";
import { kioskLookupSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { lookupKiosk } from "@/lib/server/timekeeping";
import { readDeviceKey } from "@/lib/server/kiosk-device";

export async function POST(request: Request) {
  return withApi(async () => {
    await requireUser(["kiosk", "hr_admin", "super_admin"]);
    const body = await readJson(request, kioskLookupSchema);
    const deviceKey = await readDeviceKey(body.deviceKey);
    rateLimit(`lookup:${deviceKey.slice(0, 16)}`, 30, 60_000);
    return NextResponse.json(await lookupKiosk({ employeeCode: body.employeeCode, deviceKey }));
  });
}
