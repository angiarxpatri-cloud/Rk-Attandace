import { FieldValue } from "firebase-admin/firestore";
import { requireUser } from "@/lib/server/auth";
import { adminDb } from "@/lib/firebase/admin";
import { ApiError, withApi } from "@/lib/server/http";
import { announcementForEmployee } from "@/lib/server/people";
import { getSettings } from "@/lib/server/settings";
import { companyToday } from "@/lib/time";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireUser(["employee"]);
    if (!actor.employeeId) throw new ApiError(404, "No employee profile is linked to this login.");
    const { id } = await context.params;
    const snap = await adminDb().collection("announcements").doc(id).get();
    const data = snap.data();
    const status = data?.status === "draft" || data?.status === "scheduled" || data?.status === "archived" || data?.status === "published" ? data.status : data?.active === false ? "archived" : "published";
    const settings = await getSettings();
    const expiresAt = String(data?.expiresAt ?? "");
    if (!snap.exists || status !== "published" || (expiresAt && expiresAt < companyToday(settings.timezone))) throw new ApiError(404, "Announcement was not found.");
    const employee = await adminDb().collection("employees").doc(actor.employeeId).get();
    if (!announcementForEmployee({
      audience: String(snap.data()?.audience ?? "all"),
      departmentId: String(snap.data()?.departmentId ?? ""),
      employeeIds: Array.isArray(snap.data()?.employeeIds) ? snap.data()?.employeeIds.map(String) : [],
    }, String(employee.data()?.departmentId ?? ""), actor.employeeId)) {
      throw new ApiError(403, "This announcement is not addressed to you.");
    }
    await adminDb().collection("announcementReads").doc(`${id}_${actor.employeeId}`).set({
      announcementId: id,
      employeeId: actor.employeeId,
      userId: actor.uid,
      readAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return Response.json({ ok: true });
  });
}
