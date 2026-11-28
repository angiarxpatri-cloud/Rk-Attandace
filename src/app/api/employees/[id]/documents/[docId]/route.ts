import { NextResponse } from "next/server";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { openDocument, removeDocument } from "@/lib/server/directory";
import { withApi } from "@/lib/server/http";

type Context = { params: Promise<{ id: string; docId: string }> };

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const { id, docId } = await context.params;
    return NextResponse.json(await openDocument(id, docId));
  });
}

export async function DELETE(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id, docId } = await context.params;
    await removeDocument(actor, id, docId);
    return NextResponse.json({ ok: true });
  });
}
