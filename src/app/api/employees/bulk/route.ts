import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { bulkEmployeeSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { bulkEmployeeStatus } from "@/lib/server/directory";
import { readJson, withApi } from "@/lib/server/http";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const input = await readJson(request, bulkEmployeeSchema);
    await bulkEmployeeStatus(actor, input.ids, input.status);
    return NextResponse.json({ ok: true });
  });
}
