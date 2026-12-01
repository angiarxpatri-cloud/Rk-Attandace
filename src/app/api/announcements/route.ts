import { HR_ROLES } from "@/types";
import { announcementSchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { ApiError, readJson, withApi } from "@/lib/server/http";
import { adminDb } from "@/lib/firebase/admin";
import { announcementForEmployee, createAnnouncement, listAnnouncements } from "@/lib/server/people";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser();
    if (actor.role === "kiosk") throw new ApiError(403, "Kiosk accounts cannot view announcements.");
    if (actor.role === "employee" && !actor.employeeId) throw new ApiError(403, "No employee profile is linked to this login.");
    const activeOnly = actor.role === "employee";
    let items = await listAnnouncements(activeOnly);
    if (actor.role === "employee") {
      const departmentId = actor.employeeId ? String((await adminDb().collection("employees").doc(actor.employeeId).get()).data()?.departmentId ?? "") : "";
      const reads = actor.employeeId ? await adminDb().collection("announcementReads").where("employeeId", "==", actor.employeeId).get() : null;
      const readIds = new Set(reads?.docs.map((doc) => String(doc.data().announcementId ?? "")) ?? []);
      items = items
        .filter((item) => announcementForEmployee(item, departmentId, actor.employeeId || ""))
        .map((item) => ({ ...item, read: readIds.has(item.id) }));
    }
    return Response.json({ items });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    return Response.json(await createAnnouncement(actor, await readJson(request, announcementSchema)));
  });
}
