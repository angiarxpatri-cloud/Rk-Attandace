import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { dashboardSummary } from "@/lib/server/insights";

export async function GET(request: Request) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const date = new URL(request.url).searchParams.get("date");
    return NextResponse.json(await dashboardSummary(date));
  });
}
