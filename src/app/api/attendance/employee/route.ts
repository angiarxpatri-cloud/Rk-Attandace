import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";
import { employeeAttendance } from "@/lib/server/insights";

export async function GET(request: Request) {
  return withApi(async () => {
    await requireAdmin();
    const url = new URL(request.url);
    const employeeId = url.searchParams.get("employeeId") || "";
    const from = url.searchParams.get("from") || "";
    const to = url.searchParams.get("to") || from;
    if (!employeeId) throw new ApiError(400, "Choose an employee.");
    return NextResponse.json(await employeeAttendance(employeeId, from, to));
  });
}
