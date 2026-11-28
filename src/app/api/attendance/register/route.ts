import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { attendanceRegister } from "@/lib/server/insights";

export async function GET(request: Request) {
  return withApi(async () => {
    await requireAdmin();
    const date = new URL(request.url).searchParams.get("date");
    return NextResponse.json(await attendanceRegister(date));
  });
}
