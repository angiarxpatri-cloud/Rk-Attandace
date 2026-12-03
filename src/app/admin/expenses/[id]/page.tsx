"use client";

import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ExpenseNav } from "@/components/expense-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Payload = {
  claim: { id: string; code: string; title: string; employeeName: string; departmentName: string; currency: string; status: string; paymentStatus: string; claimedAmount: number; approvedAmount: number | null; duplicateOf: string; items: { categoryName: string; expenseDate: string; amount: number; approvedAmount: number | null; merchant: string; description: string; overLimit: boolean }[] };
  files: { id: string; name: string }[];
  decisions: { id: string; action: string; reason: string; actorName: string; to: string }[];
};

export default function ExpenseDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, error, reload } = useApiData<Payload>(params.id ? `/api/expenses/claims/${params.id}` : null);
  const [decision, setDecision] = useState({ action: "approve", reason: "", approvedAmounts: "" });
  const [payment, setPayment] = useState({ status: "processing", paidAmount: "", paymentDate: "", method: "", reference: "", remarks: "" });
  const [message, setMessage] = useState("");
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading claim…</p>;
  const claim = data.claim;
  return (
    <div className="space-y-6">
      <ExpenseNav />
      <PageHeader eyebrow={claim.code} title={claim.title} description={`${claim.employeeName} · ${claim.departmentName || "No department"} · ${claim.currency} ${claim.claimedAmount}`} />
      <div className="flex flex-wrap gap-2"><StatusBadge value={claim.status} /><StatusBadge value={claim.paymentStatus} />{claim.duplicateOf ? <span className="text-sm text-amber-600">Similar to another claim. Review it; it was not rejected.</span> : null}</div>
      <Card className="space-y-2 p-4 text-sm">{claim.items.map((item, index) => <p key={`${item.categoryName}-${index}`}>{item.expenseDate} · {item.categoryName} · {item.amount} {item.approvedAmount !== null ? `approved ${item.approvedAmount}` : ""} · {item.merchant || "No merchant"} {item.overLimit ? "· above the saved category limit" : ""}<br />{item.description}</p>)}<p>Approved total: {claim.approvedAmount ?? "Not decided"}</p>{data.files.map((file) => <button key={file.id} className="block text-brand" type="button" onClick={async () => { const result = await api<{ url: string }>(`/api/expenses/files/${file.id}`); window.open(result.url, "_blank", "noopener"); }}>{file.name}</button>)}</Card>
      <Card className="space-y-2 p-4 text-sm"><h2 className="font-semibold">Approval history</h2>{data.decisions.length === 0 ? <p className="text-muted">No decisions yet.</p> : data.decisions.map((item) => <p key={item.id}>{item.action} → {item.to} · {item.actorName} {item.reason}</p>)}</Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Decision"><Select value={decision.action} onChange={(event) => setDecision({ ...decision, action: event.target.value })}>{["approve", "reject", "return", "hold", "release"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="Approved amounts" hint="Comma-separated, one per item. Leave blank to approve the claimed amounts."><Input value={decision.approvedAmounts} onChange={(event) => setDecision({ ...decision, approvedAmounts: event.target.value })} /></Field>
        <Field label="Reason"><Textarea value={decision.reason} onChange={(event) => setDecision({ ...decision, reason: event.target.value })} /></Field>
        <div className="self-end"><Button type="button" onClick={async () => { setMessage(""); try { const approvedAmounts = decision.approvedAmounts.trim() ? decision.approvedAmounts.split(",").map((item) => Number(item.trim())) : []; await postJson(`/api/expenses/claims/${claim.id}/decision`, { ...decision, approvedAmounts }); toast("Decision recorded."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not record the decision."); } }}>Record decision</Button></div>
      </Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Reimbursement record</h2>
        <p className="text-sm text-muted md:col-span-2">This records a payment. It does not send money to a bank.</p>
        <Field label="Status"><Select value={payment.status} onChange={(event) => setPayment({ ...payment, status: event.target.value })}>{["processing", "paid", "failed", "on_hold"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Field label="Paid amount"><Input type="number" min={0} value={payment.paidAmount} onChange={(event) => setPayment({ ...payment, paidAmount: event.target.value })} /></Field>
        <Field label="Date"><Input type="date" value={payment.paymentDate} onChange={(event) => setPayment({ ...payment, paymentDate: event.target.value })} /></Field>
        <Field label="Method"><Input value={payment.method} onChange={(event) => setPayment({ ...payment, method: event.target.value })} /></Field>
        <Field label="Reference"><Input value={payment.reference} onChange={(event) => setPayment({ ...payment, reference: event.target.value })} /></Field>
        <Field label="Remarks"><Input value={payment.remarks} onChange={(event) => setPayment({ ...payment, remarks: event.target.value })} /></Field>
        <Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/expenses/claims/${claim.id}/payment`, { ...payment, paidAmount: payment.paidAmount === "" ? null : Number(payment.paidAmount) }); toast("Payment recorded."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not record payment."); } }}>Save payment</Button>
      </Card>
    </div>
  );
}
