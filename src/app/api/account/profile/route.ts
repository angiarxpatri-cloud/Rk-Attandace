import { NextResponse } from "next/server";
import { profileSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { updateOwnProfile } from "@/lib/server/people";

export async function PATCH(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    return NextResponse.json(await updateOwnProfile(actor, await readJson(request, profileSchema)));
  });
}
