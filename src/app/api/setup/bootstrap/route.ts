import { NextResponse } from "next/server";
import { bootstrapSchema } from "@/lib/validators";
import { readJson, withApi } from "@/lib/server/http";
import { bootstrapWorkspace } from "@/lib/server/settings";

export async function POST(request: Request) {
  return withApi(async () => {
    const input = await readJson(request, bootstrapSchema);
    const result = await bootstrapWorkspace(input);
    return NextResponse.json(result);
  });
}
