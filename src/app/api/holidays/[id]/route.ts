import { FieldValue } from "firebase-admin/firestore";
import { requireAdmin } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { adminDb } from "@/lib/firebase/admin";
import { ApiError, readJson, withApi } from "@/lib/server/http";
import { holidayClash, holidayObserved, holidayOccurrence } from "@/lib/holiday";
import { mapHoliday } from "@/lib/server/policies";
import { getSettings } from "@/lib/server/settings";
import { companyToday } from "@/lib/time";
import { holidaySchema } from "@/lib/validators";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireAdmin();
    const { id } = await context.params;
    const input = await readJson(request, holidaySchema);
    const ref = adminDb().collection("holidays").doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new ApiError(404, "Holiday was not found.");
    const current = mapHoliday(snap.id, snap.data() ?? {});
    const settings = await getSettings();
    const today = companyToday(settings.timezone);
    if (!holidayOccurrence({ ...input, recurring: false }, input.date.slice(0, 4))) throw new ApiError(400, "That date is not a real calendar day.");
    if (input.scope === "department") {
      if (!input.departmentId) throw new ApiError(400, "Choose a department for a department holiday.");
      const department = await adminDb().collection("departments").doc(input.departmentId).get();
      if (!department.exists) throw new ApiError(400, "Choose a department that exists.");
    }
    if (holidayObserved(current, today)) {
      const dateChanged = current.recurring ? input.date.slice(5) !== current.date.slice(5) : input.date !== current.date;
      const audienceChanged = input.scope !== current.scope || input.departmentId !== current.departmentId || input.recurring !== current.recurring;
      if (dateChanged || audienceChanged) throw new ApiError(409, "This holiday has already applied. You can correct the name, not the date or who it covers.");
    }
    const others = (await adminDb().collection("holidays").get()).docs.map((doc) => mapHoliday(doc.id, doc.data())).filter((item) => item.id !== id);
    if (others.some((item) => holidayClash(item, input))) throw new ApiError(409, "A holiday for that audience already exists on that date.");
    await ref.set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    await audit(actor, {
      action: "holiday.update",
      entity: "holidays",
      entityId: id,
      summary: `Updated holiday ${input.name}.`,
      before: { name: current.name, date: current.date, scope: current.scope },
      after: { name: input.name, date: input.date, scope: input.scope },
    });
    return Response.json({ ok: true });
  });
}

export async function DELETE(_request: Request, context: Context) {
  return withApi(async () => {
    const actor = await requireAdmin();
    const { id } = await context.params;
    const ref = adminDb().collection("holidays").doc(id);
    const snap = await ref.get();
    if (!snap.exists) throw new ApiError(404, "Holiday was not found.");
    const settings = await getSettings();
    if (holidayObserved(mapHoliday(snap.id, snap.data() ?? {}), companyToday(settings.timezone))) {
      throw new ApiError(409, "This holiday has already applied. Leave it so past attendance stays marked as a holiday.");
    }
    await ref.delete();
    await audit(actor, { action: "holiday.delete", entity: "holidays", entityId: id, summary: `Deleted holiday ${String(snap.data()?.name ?? id)}.` });
    return Response.json({ ok: true });
  });
}
