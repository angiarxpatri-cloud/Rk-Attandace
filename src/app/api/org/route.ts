import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { getDirectory } from "@/lib/server/people";

export async function GET() {
  return withApi(async () => {
    await requireUser();
    return NextResponse.json(await getDirectory());
  });
}
