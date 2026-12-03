"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { postJson } from "@/lib/api";
import { localMonth } from "@/lib/time";

type Line = { name: string; kind: string; amount: number };
type Adjustment = { kind: string; amount: number; reason: string };
type RecordRow = { id: string; employeeName?: string; employeeCode?: string; paidDays?: number; unpaidLeaveDays?: number; gross?: number; totalDeductions?: number; net?: number; error?: string; status?: string; lines?: Line[]; adjustments?: Adjustment[]; amountWords?: string };

export default function PayrollProcessPage() {
  const [period, setPeriod] = useState(localMonth);
  const preview = useApiData<{ run: { status?: string } | null; records: RecordRow[] }>(`/api/payroll/runs?period=${period}`);
  const [adjusting, setAdjusting] = useState<RecordRow | null>(null);
  const [viewing, setViewing] = useState<RecordRow | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const acting = useRef(false);
  const steps = ["Select month", "Calculate", "Review", "Correct", "Submit", "Approve", "Finalize"];

  async function act(action: string) {
    if (acting.current) return;
    acting.current = true;
    try {
      await postJson("/api/payroll/runs", { period, action });
      toast.success(action === "calculate" ? "Payroll calculated" : "Payroll updated");
      setConfirming(null);
      await preview.reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update payroll.");
    } finally {
      acting.current = false;
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Payroll" title="Process payroll" description="Calculate, review, approve, and finalize. A finalized month is locked and is not recalculated." />
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field label="Month"><Input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} /></Field>
        <Button onClick={() => setConfirming("calculate")}>Calculate</Button>
        <Button variant="secondary" onClick={() => setConfirming("submit")}>Submit</Button>
        <Button variant="secondary" onClick={() => setConfirming("approve")}>Approve</Button>
        <Button variant="secondary" onClick={() => setConfirming("finalize")}>Finalize</Button>
        <Button variant="ghost" onClick={() => setConfirming("cancel")}>Cancel</Button>
        <Button variant="ghost" onClick={() => setConfirming("reopen")}>Reopen</Button>
      </Card>
      <Card className="p-4 text-sm"><p className="text-muted">{steps.join(" → ")}</p><p className="mt-2">Status: {preview.data?.run?.status || "Not started"}. Finalize locks the month and generates payslips.</p></Card>
      <Card>
        {preview.loading ? <p className="p-6 text-sm text-muted">Loading…</p> : preview.error ? <EmptyState title="Unavailable" body={preview.error} /> : (preview.data?.records.length ?? 0) === 0 ? <EmptyState title="Nothing calculated" body="Choose the month and calculate to build the preview." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase text-muted"><tr><th className="px-4 py-3">Employee</th><th>Paid days</th><th>Unpaid leave</th><th>Gross</th><th>Deductions</th><th>Net</th><th></th></tr></thead>
              <tbody>
                {preview.data?.records.map((row) => (
                  <tr key={row.id} className="border-t border-line">
                    <td className="px-4 py-3">{row.employeeName || "Missing salary"}<span className="block text-xs text-muted">{row.employeeCode} {row.error}</span></td>
                    <td>{row.paidDays ?? "—"}</td>
                    <td>{row.unpaidLeaveDays ?? "—"}</td>
                    <td>{row.gross ?? "—"}</td>
                    <td>{row.totalDeductions ?? "—"}</td>
                    <td>{row.net ?? "—"}</td>
                    <td className="space-x-2 px-4">{row.status ? <StatusBadge value={row.status.toLowerCase()} /> : null}{row.error ? null : <Button size="sm" variant="ghost" onClick={() => setViewing(row)}>Breakdown</Button>}{row.error ? null : <Button size="sm" variant="secondary" onClick={() => setAdjusting(row)}>Correct</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Dialog open={Boolean(viewing)} onClose={() => setViewing(null)} title={viewing?.employeeName || "Breakdown"} description={viewing?.amountWords}>
        <div className="space-y-2 text-sm">{viewing?.lines?.map((line, index) => <div key={`${line.name}-${index}`} className="flex justify-between gap-3"><span>{line.name} · {line.kind}</span><span>{line.amount}</span></div>)}{viewing?.adjustments?.map((item, index) => <div key={`adjustment-${index}`} className="flex justify-between gap-3"><span>Correction · {item.kind} · {item.reason}</span><span>{item.amount}</span></div>)}<p>Gross {viewing?.gross} · Deductions {viewing?.totalDeductions} · Net {viewing?.net}</p></div>
      </Dialog>
      <Dialog open={Boolean(confirming)} onClose={() => setConfirming(null)} title="Confirm payroll action" description={confirming === "finalize" ? "Finalizing locks this month. Later attendance changes will not alter it." : confirming === "calculate" ? "Calculating again replaces the draft figures for this month, including corrections." : "This writes an audited payroll status change."}>
        <Button onClick={() => { if (confirming) void act(confirming); }}>Confirm {confirming}</Button>
      </Dialog>
      <Dialog open={Boolean(adjusting)} onClose={() => setAdjusting(null)} title="Correct payroll" description="The reason is stored on the record and in the audit log.">
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          if (!adjusting) return;
          const form = new FormData(event.currentTarget);
          try {
            await postJson(`/api/payroll/records/${adjusting.id}`, { amount: Number(form.get("amount")), kind: form.get("kind"), reason: form.get("reason") });
            toast.success("Correction saved");
            setAdjusting(null);
            await preview.reload();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not save the correction.");
          }
        }}>
          <Field label="Kind"><Select name="kind" defaultValue="earning"><option value="earning">Earning</option><option value="deduction">Deduction</option></Select></Field>
          <Field label="Amount"><Input name="amount" type="number" min={1} required /></Field>
          <Field label="Reason"><Input name="reason" required /></Field>
          <Button type="submit">Save correction</Button>
        </form>
      </Dialog>
    </div>
  );
}
