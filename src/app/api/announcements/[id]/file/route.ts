import { FieldValue } from "firebase-admin/firestore";
import { HR_ROLES } from "@/types";
import { requireUser } from "@/lib/server/auth";
import { adminDb } from "@/lib/firebase/admin";
import { ApiError, withApi } from "@/lib/server/http";
import { announcementForEmployee } from "@/lib/server/people";
import { getSettings } from "@/lib/server/settings";
import { assertDocument, assertImage, signedReadUrl, uploadPrivate } from "@/lib/server/storage";
import { companyToday } from "@/lib/time";

type Context = { params: Promise<{ id: string }> };

async function visible(actorEmployeeId: string, id: string) {
  if (!actorEmployeeId) throw new ApiError(403, "No employee profile is linked to this login.");
  const snap = await adminDb().collection("announcements").doc(id).get();
  if (!snap.exists) throw new ApiError(404, "Announcement was not found.");
  const data = snap.data() ?? {};
  const status = data.status === "draft" || data.status === "scheduled" || data.status === "archived" || data.status === "published" ? data.status : data.active === false ? "archived" : "published";
  const settings = await getSettings();
  const expiresAt = String(data.expiresAt ?? "");
  if (status !== "published" || (expiresAt && expiresAt < companyToday(settings.timezone))) throw new ApiError(404, "Announcement was not found.");
  const employee = await adminDb().collection("employees").doc(actorEmployeeId).get();
  if (!announcementForEmployee({
    audience: String(data.audience ?? "all"),
    departmentId: String(data.departmentId ?? ""),
    employeeIds: Array.isArray(data.employeeIds) ? data.employeeIds.map(String) : [],
  }, String(employee.data()?.departmentId ?? ""), actorEmployeeId)) {
    throw new ApiError(403, "This announcement is not addressed to you.");
  }
  return data;
}

export async function GET(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin", "employee"]);
    const { id } = await context.params;
    const kind = new URL(request.url).searchParams.get("kind") === "cover" ? "coverPath" : "attachmentPath";
    const data = actor.role === "employee" ? await visible(actor.employeeId || "", id) : (await adminDb().collection("announcements").doc(id).get()).data();
    const path = String(data?.[kind] ?? "");
    if (!path.startsWith(`announcements/${id}/`) || path.includes("..")) throw new ApiError(404, "This file is not available.");
    return Response.json({ url: await signedReadUrl(path), name: kind === "coverPath" ? "cover" : String(data?.attachmentName ?? "attachment") });
  });
}

export async function POST(request: Request, context: Context) {
  return withApi(async () => {
    await requireUser(HR_ROLES);
    const { id } = await context.params;
    const ref = adminDb().collection("announcements").doc(id);
    if (!(await ref.get()).exists) throw new ApiError(404, "Announcement was not found.");
    const form = await request.formData();
    const file = form.get("file");
    const kind = form.get("kind") === "cover" ? "cover" : "attachment";
    if (!(file instanceof File)) throw new ApiError(400, "Choose a file.");
    const contentType = file.type === "image/jpg" ? "image/jpeg" : file.type;
    const buffer = Buffer.from(await file.arrayBuffer());
    const storedType = kind === "cover" ? contentType : assertDocument(buffer, contentType);
    if (kind === "cover") assertImage(buffer, contentType);
    const path = `announcements/${id}/${kind}-${Date.now()}`;
    try {
      await uploadPrivate(path, buffer, storedType);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, "File storage is not ready. Enable Firebase Storage and billing for this project, then try the upload again.");
    }
    await ref.set(kind === "cover"
      ? { coverPath: path, updatedAt: FieldValue.serverTimestamp() }
      : { attachmentPath: path, attachmentName: file.name.slice(0, 120), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return Response.json({ ok: true });
  });
}
