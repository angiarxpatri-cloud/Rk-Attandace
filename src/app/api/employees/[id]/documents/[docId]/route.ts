import { HR_ROLES, type SessionUser } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { openDocument, removeDocument } from "@/lib/server/directory";
import { ApiError, withApi } from "@/lib/server/http";

type Context = { params: Promise<{ id: string; docId: string }> };

function assertDocumentReader(actor: SessionUser, employeeId: string) {
  if (actor.role === "employee") {
    if (actor.employeeId !== employeeId) throw new ApiError(403, "You can only open your own documents.");
    return;
  }
  if (actor.role !== "hr_admin" && actor.role !== "super_admin") {
    throw new ApiError(403, "You cannot open employee documents.");
  }
}

export async function GET(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser();
    const { id, docId } = await context.params;
    assertDocumentReader(actor, id);
    return Response.json(await openDocument(id, docId));
  });
}

export async function DELETE(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const { id, docId } = await context.params;
    await removeDocument(actor, id, docId);
    return Response.json({ ok: true });
  });
}
