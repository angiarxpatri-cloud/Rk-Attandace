import { HR_ROLES } from "@/types";
import { payrollPaySchema } from "@/lib/validators";
import { requireUser } from "@/lib/server/auth";
import { readJson, withApi } from "@/lib/server/http";
import { ApiError } from "@/lib/server/http";
import { approvePayroll, calculatePayroll, cancelPayroll, finalizePayroll, markPaid, payrollPreview, reopenPayroll, submitPayroll } from "@/lib/server/payroll";

export async function GET(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const period = new URL(request.url).searchParams.get("period") || "";
    return Response.json(await payrollPreview(actor, period));
  });
}

export async function POST(request: Request) {
  return withApi(async () => {
    const actor = await requireUser(HR_ROLES);
    const body = await request.json() as { period?: string; action?: string };
    const period = body.period || "";
    const action = body.action || "calculate";
    if (action === "calculate") return Response.json(await calculatePayroll(actor, period));
    if (action === "submit") { await submitPayroll(actor, period); return Response.json({ ok: true }); }
    if (action === "approve") { await approvePayroll(actor, period); return Response.json({ ok: true }); }
    if (action === "finalize") { await finalizePayroll(actor, period); return Response.json({ ok: true }); }
    if (action === "cancel") { await cancelPayroll(actor, period); return Response.json({ ok: true }); }
    if (action === "reopen") { await reopenPayroll(actor, period); return Response.json({ ok: true }); }
    if (action === "pay") {
      const payment = await readJson(new Request(request.url, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }), payrollPaySchema);
      await markPaid(actor, period, payment);
      return Response.json({ ok: true });
    }
    throw new ApiError(400, "Unknown payroll action.");
  });
}
