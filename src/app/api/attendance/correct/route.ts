import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { correctionSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { correctAttendance } from "@/lib/server/timekeeping";

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return NextResponse.json(await correctAttendance(actor, await readJson(request, correctionSchema)));
  });
}
