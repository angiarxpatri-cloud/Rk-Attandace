"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ExpenseNav } from "@/components/expense-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, StatusBadge } from "@/components/ui";
import { postJson } from "@/lib/api";

type Row = { id: string; code: string; employeeName: string; purpose: string; status: string; requestedAmount: number; approvedAmount: number | null; issuedAmount: number; actualAmount: number; balance: number; currency: string };

export default function AdvancesPage() {
  const { data, error, reload } = useApiData<{ items: Row[] }>("/api/expenses/advances");
  const [issue, setIssue] = useState({ id: "", issuedAmount: "", reference: "" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Expenses" title="Travel advances" description="There is no travel module or settlement deadline. The balance is the issued amount minus approved expenses linked to the advance. Recording an issue does not transfer money." />
      <ExpenseNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No advances" body="Employee requests appear here." /> : (data?.items ?? []).map((item) => (
        <Card key={item.id} className="space-y-2 p-4 text-sm">
          <p className="font-medium">{item.code} · {item.employeeName} <StatusBadge value={item.status} /></p>
          <p>{item.purpose}</p>
          <p>Requested {item.currency} {item.requestedAmount} · approved {item.approvedAmount ?? "—"} · issued {item.issuedAmount} · expenses {item.actualAmount} · balance {item.balance}</p>
          {item.status === "submitted" ? <Button type="button" onClick={async () => { await postJson(`/api/expenses/advances/${item.id}/decision`, { action: "approve", approvedAmount: item.requestedAmount, reason: "" }); toast("Advance approved."); await reload(); }}>Approve requested amount</Button> : null}
        </Card>
      ))}
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Field label="Advance id"><Input value={issue.id} onChange={(event) => setIssue({ ...issue, id: event.target.value })} /></Field>
        <Field label="Issued amount"><Input type="number" min={0} value={issue.issuedAmount} onChange={(event) => setIssue({ ...issue, issuedAmount: event.target.value })} /></Field>
        <Field label="Reference"><Input value={issue.reference} onChange={(event) => setIssue({ ...issue, reference: event.target.value })} /></Field>
        {message ? <p className="text-sm text-rose-600 md:col-span-3">{message}</p> : null}
        <Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/expenses/advances/${issue.id}/issue`, { issuedAmount: Number(issue.issuedAmount), reference: issue.reference }); toast("Issued amount recorded."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not record the issue."); } }}>Record issued amount</Button>
      </Card>
    </div>
  );
}
