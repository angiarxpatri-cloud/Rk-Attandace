import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { withApi } from "@/lib/server/http";
import { listUsers } from "@/lib/server/people";

export async function GET() {
  return withApi(async () => {
    await requireUser(["super_admin"]);
    return NextResponse.json({ items: await listUsers() });
  });
}
