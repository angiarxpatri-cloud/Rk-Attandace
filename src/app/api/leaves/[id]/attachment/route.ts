import { NextResponse } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { ApiError, withApi } from "@/lib/server/http";
import { attachLeaveFile, openLeaveFile } from "@/lib/server/timekeeping";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser();
    const { id } = await context.params;
    return NextResponse.json(await openLeaveFile(actor, id));
  });
}

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    const { id } = await context.params;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Choose a supporting document.");
    const contentType = file.type === "image/jpg" ? "image/jpeg" : file.type;
    return NextResponse.json(await attachLeaveFile(actor, id, {
      buffer: Buffer.from(await file.arrayBuffer()),
      contentType,
      name: file.name,
    }));
  });
}
