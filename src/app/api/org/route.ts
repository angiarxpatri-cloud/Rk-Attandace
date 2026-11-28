import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { getDirectory } from "@/lib/server/people";

export async function GET() {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    return NextResponse.json(await getDirectory());
  });
}
