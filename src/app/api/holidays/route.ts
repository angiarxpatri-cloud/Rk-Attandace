import { FieldValue } from "firebase-admin/firestore";
import { requireAdmin, requireUser } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { adminDb } from "@/lib/firebase/admin";
import { ApiError, readJson, withApi } from "@/lib/server/http";
import { createBulkNotifications } from "@/lib/server/notify";
import { holidayClash, holidayOccurrence } from "@/lib/holiday";
import { mapHoliday } from "@/lib/server/policies";
import { getSettings } from "@/lib/server/settings";
import { companyToday } from "@/lib/time";
import { holidaySchema } from "@/lib/validators";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin", "employee"]);
    const settings = await getSettings();
    const snap = await adminDb().collection("holidays").get();
    let items = snap.docs.map((doc) => mapHoliday(doc.id, doc.data())).sort((a, b) => a.date.slice(5).localeCompare(b.date.slice(5)) || a.name.localeCompare(b.name));
    if (actor.role === "employee") {
      if (!actor.employeeId) throw new ApiError(403, "No employee profile is linked to this login.");
      const employee = await adminDb().collection("employees").doc(actor.employeeId).get();
      if (!employee.exists) throw new ApiError(404, "Employee was not found.");
      const departmentId = String(employee.data()?.departmentId ?? "");
      items = items.filter((item) => item.scope !== "department" || item.departmentId === departmentId);
    }
    return Response.json({ items, today: companyToday(settings.timezone) });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireAdmin();
    const input = await readJson(request, holidaySchema);
    if (!holidayOccurrence({ ...input, recurring: false }, input.date.slice(0, 4))) throw new ApiError(400, "That date is not a real calendar day.");
    if (input.scope === "department") {
      if (!input.departmentId) throw new ApiError(400, "Choose a department for a department holiday.");
      const department = await adminDb().collection("departments").doc(input.departmentId).get();
      if (!department.exists) throw new ApiError(400, "Choose a department that exists.");
    }
    const existing = (await adminDb().collection("holidays").get()).docs.map((doc) => mapHoliday(doc.id, doc.data()));
    if (existing.some((item) => holidayClash(item, input))) throw new ApiError(409, "A holiday for that audience already exists on that date.");
    const ref = adminDb().collection("holidays").doc();
    await ref.set({ ...input, createdAt: FieldValue.serverTimestamp(), createdBy: actor.uid });
    const employees = await adminDb().collection("employees").where("status", "==", "active").get();
    const recipients = employees.docs.flatMap((doc) => {
      if (input.scope === "department" && doc.data().departmentId !== input.departmentId) return [];
      const authUid = String(doc.data().authUid ?? "");
      return authUid ? [authUid] : [];
    });
    await createBulkNotifications(recipients, {
      title: "Upcoming holiday",
      body: `${input.name} is on ${input.date}.`,
      type: "holiday",
      href: "/employee/dashboard",
      dedupeKey: `holiday:${ref.id}`,
    });
    await audit(actor, { action: "holiday.create", entity: "holidays", entityId: ref.id, summary: `Added holiday ${input.name} on ${input.date}.` });
    return Response.json({ id: ref.id });
  });
}
