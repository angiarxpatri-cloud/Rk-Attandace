import { NextResponse } from "next/server";
import { z } from "zod";
import { clearSession, createSession } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";

const schema = z.object({ idToken: z.string().min(20) });

export async function POST(request: Request) {
  return withApi(async () => {
    const body = await readJson(request, schema);
    await createSession(body.idToken);
    return NextResponse.json({ ok: true });
  });
}

export async function DELETE() {
  return withApi(async () => {
    await clearSession();
    return NextResponse.json({ ok: true });
  });
}
