import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { listAttendance } from "@/lib/server/timekeeping";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser();
    if (actor.role === "kiosk") {
      return NextResponse.json({ error: "Kiosk accounts use the gate terminal." }, { status: 403 });
    }
    return NextResponse.json(await listAttendance(actor, new URL(request.url)));
  });
}
