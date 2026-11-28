import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/lib/server/audit";
import { readJson, withApi } from "@/lib/server/http";

const schema = z.object({ email: z.email("Enter a valid work email.") });

export async function POST(request: Request) {
  return withApi(async () => {
    const body = await readJson(request, schema);
    await audit({ uid: "anonymous", displayName: body.email }, {
      action: "auth.login_failed",
      entity: "users",
      entityId: "",
      summary: `Failed sign-in for ${body.email}.`,
    });
    return NextResponse.json({ ok: true });
  });
}
