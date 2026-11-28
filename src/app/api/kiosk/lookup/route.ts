import { NextResponse } from "next/server";
import { kioskLookupSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { lookupKiosk } from "@/lib/server/timekeeping";

export async function POST(request: Request) {
  return withApi(async () => {
    await requireUser(["kiosk", "hr_admin", "super_admin"]);
    return NextResponse.json(await lookupKiosk(await readJson(request, kioskLookupSchema)));
  });
}
