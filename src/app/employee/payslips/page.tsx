"use client";

import { useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Skeleton } from "@/components/ui";

type Line = { name?: string; kind?: string; amount?: number };
type Payslip = { id: string; period?: string; net?: number; gross?: number; totalDeductions?: number; status?: string; paidDays?: number; unpaidLeaveDays?: number; amountWords?: string; lines?: Line[]; adjustments?: { kind?: string; amount?: number; reason?: string }[]; payment?: { date?: string; reference?: string; method?: string; notes?: string } };
type Revision = { effectiveFrom: string; reason: string; byName: string; gross: number; net: number };

function rupees(value: number | undefined) {
  if (value == null || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

export default function EmployeePayslipsPage() {
  const { user } = useAuth();
  const { data, error, loading } = useApiData<{ items: Payslip[] }>("/api/payroll/payslips");
  const profile = useApiData<{ profile: { revisions: Revision[] } }>(user?.employeeId ? `/api/payroll/profiles/${user.employeeId}` : null);
  const [period, setPeriod] = useState("");
  const items = data?.items ?? [];
  const selected = period ? items.find((item) => item.period === period) : items[0];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Pay" title="Payslips" description="Finalized payslips for your own salary. Draft payroll is not shown here." />
      <Card className="max-w-xs p-4"><Field label="Month"><Input type="month" value={period || selected?.period || ""} onChange={(event) => setPeriod(event.target.value)} /></Field></Card>
      {loading ? <Skeleton className="h-40" /> : error ? <Card><EmptyState title="Unavailable" body={error} /></Card> : !selected ? <Card><EmptyState title={period ? "No payslip for this month" : "No payslips"} body={period ? "Payroll for the selected month is not published." : "A payslip appears here after HR finalizes the month."} /></Card> : (
        <Card className="p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold">{selected.period}</h2>
              <p className="text-sm text-muted">{selected.status}{selected.payment?.reference ? ` · ${selected.payment.method} ${selected.payment.reference} on ${selected.payment.date}` : " · Payment not recorded"}</p>
            </div>
            <form method="get" action={`/api/payroll/payslips/${selected.id}`}><Button variant="secondary" type="submit">Download PDF</Button></form>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <p className="text-sm">Gross <span className="block text-lg font-semibold">{rupees(selected.gross)}</span></p>
            <p className="text-sm">Deductions <span className="block text-lg font-semibold">{rupees(selected.totalDeductions)}</span></p>
            <p className="text-sm">Net <span className="block text-lg font-semibold">{rupees(selected.net)}</span></p>
          </div>
          <div className="mt-4 divide-y divide-line text-sm">
            {selected.lines?.map((line, index) => <div key={`${line.name}-${index}`} className="flex justify-between gap-3 py-2"><span>{line.name} · {line.kind}</span><span>{rupees(line.amount)}</span></div>)}
            {selected.adjustments?.map((item, index) => <div key={`adjustment-${index}`} className="flex justify-between gap-3 py-2"><span>Correction · {item.kind} · {item.reason}</span><span>{rupees(item.amount)}</span></div>)}
          </div>
          <p className="mt-3 text-sm text-muted">Paid days {selected.paidDays ?? "—"} · Unpaid leave {selected.unpaidLeaveDays ?? "—"}</p>
          {selected.amountWords ? <p className="mt-1 text-sm">{selected.amountWords}</p> : null}
        </Card>
      )}
      <Card className="p-5">
        <h2 className="font-semibold">Salary revisions</h2>
        <div className="mt-3 space-y-2 text-sm">
          {(profile.data?.profile.revisions.length ?? 0) === 0 ? <p className="text-muted">No salary revision is on file.</p> : profile.data?.profile.revisions.map((item, index) => <p key={`${item.effectiveFrom}-${index}`}>{item.effectiveFrom} · gross {rupees(item.gross)} · net {rupees(item.net)} · {item.reason}</p>)}
        </div>
      </Card>
    </div>
  );
}
