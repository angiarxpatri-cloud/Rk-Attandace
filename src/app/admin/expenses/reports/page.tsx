"use client";

import { useState } from "react";
import { ExpenseNav } from "@/components/expense-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader } from "@/components/ui";

type Row = { id: string; code: string; employeeName: string; departmentName: string; title: string; claimedAmount: number; approvedAmount: number | null; status: string; paymentStatus: string };

export default function ExpenseReportsPage() {
  const [period, setPeriod] = useState("");
  const report = useApiData<{ rows: Row[]; outstanding: number; currency: string }>("/api/expenses/reports");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Expenses" title="Expense reports" description="The claim CSV is for HR. The payroll file lists approved claims for a month and does not change salary records." actions={<Button type="button" onClick={() => window.open("/api/expenses/reports?format=csv")}>Export CSV</Button>} />
      <ExpenseNav />
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <Field label="Payroll month"><Input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} /></Field>
        <Button type="button" onClick={() => period && window.open(`/api/expenses/payroll-export?period=${period}`)}>Payroll export</Button>
      </Card>
      {report.error ? <p className="text-sm text-rose-600">{report.error}</p> : null}
      {report.data && report.data.rows.length === 0 ? <EmptyState title="No claims" body="Reports fill in after claims are stored." /> : <ul className="space-y-1 text-sm">{(report.data?.rows ?? []).map((item) => <li key={item.id}>{item.code} · {item.employeeName} · {item.departmentName} · {item.title} · {item.claimedAmount} / {item.approvedAmount ?? "—"} · {item.status} · {item.paymentStatus}</li>)}</ul>}
    </div>
  );
}
