import { NextResponse } from "next/server";
import { staffAccountSchema } from "@/lib/validators";
import { requireRole } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { createStaffAccount, listUsers } from "@/lib/server/people";

export async function GET() {
  return withApi(async () => {
    await requireRole(["super_admin"]);
    return NextResponse.json({ items: await listUsers() });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireRole(["super_admin"]);
    const created = await createStaffAccount(actor, await readJson(request, staffAccountSchema));
    return NextResponse.json(created);
  });
}
