"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { postJson } from "@/lib/api";
import { localMonth } from "@/lib/time";

type Row = { id: string; employeeName?: string; employeeCode?: string; net?: number; status?: string; payment?: { date?: string; reference?: string; method?: string } };

export default function PayrollPaymentsPage() {
  const [period, setPeriod] = useState(localMonth);
  const [confirming, setConfirming] = useState(false);
  const preview = useApiData<{ records: Row[] }>(`/api/payroll/runs?period=${period}`);
  const pending = preview.data?.records.filter((row) => row.status !== "PAID") ?? [];
  const paid = preview.data?.records.filter((row) => row.status === "PAID" || row.payment?.reference) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Payroll" title="Payments" description="Record that salary was paid. This does not connect to a bank or payment gateway." actions={<button className="text-sm text-brand" onClick={() => {
        const lines = [["Employee", "Code", "Net", "Status", "Date", "Reference", "Method"], ...(preview.data?.records ?? []).map((row) => [row.employeeName, row.employeeCode, row.net, row.status, row.payment?.date, row.payment?.reference, row.payment?.method])];
        const blob = new Blob([lines.map((row) => row.map((cell) => { let text = String(cell ?? ""); if (/^[=+\-@]/.test(text)) text = `'${text}`; return `"${text.replaceAll("\"", "\"\"")}"`; }).join(",")).join("\n")], { type: "text/csv" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `payroll-payments-${period}.csv`;
        link.click();
        URL.revokeObjectURL(url);
      }}>Export CSV</button>} />
      <Card className="p-4"><Field label="Month"><Input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} /></Field></Card>
      <Card className="p-5">
        <form id="payment-form" className="grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            await postJson("/api/payroll/runs", { period, action: "pay", date: form.get("date"), reference: form.get("reference"), method: form.get("method"), notes: form.get("notes") || "" });
            toast.success("Payment recorded");
            setConfirming(false);
            await preview.reload();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not record the payment.");
          }
        }}>
          <Field label="Payment date"><Input name="date" type="date" required /></Field>
          <Field label="Reference"><Input name="reference" required /></Field>
          <Field label="Method"><Select name="method" defaultValue="bank"><option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="cheque">Cheque</option></Select></Field>
          <Field label="Notes"><Input name="notes" /></Field>
          <Button type="button" onClick={() => setConfirming(true)}>Review payment</Button>
          <Dialog open={confirming} onClose={() => setConfirming(false)} title="Record payment" description="This stores the payment reference. It does not send money to a bank.">
            <Button type="submit" form="payment-form">Mark month paid</Button>
          </Dialog>
        </form>
      </Card>
      <Card>
        {preview.loading ? <p className="p-6 text-sm text-muted">Loading…</p> : preview.error ? <EmptyState title="Unavailable" body={preview.error} /> : (preview.data?.records.length ?? 0) === 0 ? <EmptyState title="No payroll" body="Finalize the month before recording payment." /> : (
          <div className="grid gap-4 p-5 md:grid-cols-2">
            <div><h2 className="font-semibold">Pending · {pending.length}</h2><div className="mt-2 space-y-2 text-sm">{pending.length === 0 ? <p className="text-muted">Nothing is waiting for a payment record.</p> : pending.map((row) => <p key={row.id}>{row.employeeName} · {row.net} · {row.status}</p>)}</div></div>
            <div><h2 className="font-semibold">Recorded · {paid.length}</h2><div className="mt-2 space-y-2 text-sm">{paid.length === 0 ? <p className="text-muted">No payment reference yet.</p> : paid.map((row) => <p key={row.id}>{row.employeeName} · {row.payment?.method} {row.payment?.reference}</p>)}</div></div>
          </div>
        )}
      </Card>
    </div>
  );
}
