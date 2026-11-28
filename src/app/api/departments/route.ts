import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { departmentSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { createDepartment } from "@/lib/server/people";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return NextResponse.json(await createDepartment(actor, await readJson(request, departmentSchema)));
  });
}
