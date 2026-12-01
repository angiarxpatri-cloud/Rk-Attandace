import { FieldValue } from "firebase-admin/firestore";
import { requireUser } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { adminDb } from "@/lib/firebase/admin";
import { ApiError, readJson, withApi } from "@/lib/server/http";
import { mapBalance, mapEmployee } from "@/lib/server/mappers";
import { leaveYear } from "@/lib/time";
import { balanceAdjustSchema } from "@/lib/validators";
import { getSettings } from "@/lib/server/settings";

export async function GET() {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin"]);
    const settings = await getSettings();
    const year = leaveYear(settings.timezone, settings.leaveYearStart);
    const [employees, balances] = await Promise.all([
      adminDb().collection("employees").get(),
      adminDb().collection("leaveBalances").get(),
    ]);
    const stored = new Map(balances.docs.map((doc) => [doc.id, mapBalance(doc.id, doc.data(), year)]));
    const items = employees.docs.map((doc) => {
      const employee = mapEmployee(doc.id, doc.data());
      return { employee, balance: stored.get(doc.id) ?? mapBalance(doc.id, undefined, year) };
    }).sort((a, b) => a.employee.fullName.localeCompare(b.employee.fullName));
    return Response.json({ items, actor: actor.uid });
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(["super_admin", "hr_admin"]);
    const input = await readJson(request, balanceAdjustSchema);
    const settings = await getSettings();
    const year = leaveYear(settings.timezone, settings.leaveYearStart);
    const employee = await adminDb().collection("employees").doc(input.employeeId).get();
    if (!employee.exists) throw new ApiError(404, "Employee was not found.");
    const builtIn = input.type === "casual" || input.type === "sick" || input.type === "earned" || input.type === "unpaid";
    const ref = adminDb().collection("leaveBalances").doc(input.employeeId);
    await adminDb().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const balance = mapBalance(input.employeeId, snap.data(), year);
      const bucket = input.type === "casual" || input.type === "sick" || input.type === "earned" || input.type === "unpaid" ? balance[input.type] : balance.extra[input.type] ?? { allocated: 0, used: 0 };
      const next = { allocated: input.allocated, used: bucket.used };
      const entry = { type: input.type, from: bucket.allocated, to: input.allocated, reason: input.reason, byName: actor.displayName, at: new Date().toISOString() };
      const history = Array.isArray(snap.data()?.adjustments) ? snap.data()?.adjustments : [];
      tx.set(ref, {
        year,
        ...(builtIn ? { [input.type]: next } : { extra: { ...balance.extra, [input.type]: next } }),
        adjustments: [...history, entry].slice(-40),
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    });
    await audit(actor, { action: "leave.balance", entity: "leaveBalances", entityId: input.employeeId, summary: `Set ${input.type} allowance to ${input.allocated}: ${input.reason}` });
    return Response.json({ ok: true });
  });
}
