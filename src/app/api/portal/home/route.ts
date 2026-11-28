import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { portalHome } from "@/lib/server/insights";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    const month = new URL(request.url).searchParams.get("month") || "";
    return NextResponse.json(await portalHome(actor, month));
  });
}
