import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";

export async function GET() {
  return withApi(async () => {
    const user = await requireUser();
    return NextResponse.json({ user });
  });
}
