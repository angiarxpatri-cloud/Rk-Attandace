import { HR_ROLES, type SessionUser } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { addDocument, listDocuments } from "@/lib/server/directory";
import { ApiError, withApi } from "@/lib/server/http";

type Context = { params: Promise<{ id: string }> };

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
    const { id } = await context.params;
    assertDocumentReader(actor, id);
    const items = (await listDocuments(id)).map((item) => ({
      id: item.id,
      employeeId: item.employeeId,
      name: item.name,
      kind: item.kind,
      contentType: item.contentType,
      size: item.size,
      uploadedByName: actor.role === "employee" ? "" : item.uploadedByName,
      createdAt: item.createdAt,
    }));
    return Response.json({ items });
  });
}

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser();
    const { id } = await context.params;
    if (actor.role === "employee") {
      if (actor.employeeId !== id) throw new ApiError(403, "You can only upload your own documents.");
    } else if (!HR_ROLES.includes(actor.role)) {
      throw new ApiError(403, "You cannot upload employee documents.");
    }
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Choose a document to upload.");
    if (file.size > 5_000_000) throw new ApiError(400, "Document must be smaller than 5 MB.");
    if (file.size < 32) throw new ApiError(400, "The file looks empty.");
    const contentType = file.type === "image/jpg" ? "image/jpeg" : file.type;
    const saved = await addDocument(actor, id, {
      buffer: Buffer.from(await file.arrayBuffer()),
      contentType,
      name: file.name,
    }, String(form.get("kind") || "other"));
    return Response.json(saved);
  });
}
