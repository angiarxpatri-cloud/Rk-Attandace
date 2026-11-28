import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { addDocument, listDocuments } from "@/lib/server/directory";
import { ApiError, withApi } from "@/lib/server/http";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    void actor;
    const { id } = await context.params;
    return NextResponse.json({ items: await listDocuments(id) });
  });
}

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id } = await context.params;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Choose a document to upload.");
    const contentType = file.type === "image/jpg" ? "image/jpeg" : file.type;
    const saved = await addDocument(actor, id, {
      buffer: Buffer.from(await file.arrayBuffer()),
      contentType,
      name: file.name,
    }, String(form.get("kind") || "other"));
    return NextResponse.json(saved);
  });
}
