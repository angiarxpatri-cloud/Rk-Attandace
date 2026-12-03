"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";

type Claim = { id: string; code: string; title: string; status: string; claimedAmount: number; currency: string; paymentStatus: string };

export default function EmployeeExpensesPage() {
  const mine = useApiData<{ items: Claim[]; assigned: Claim[]; currency: string }>("/api/expenses/mine");
  const categories = useApiData<{ items: { id: string; name: string }[] }>("/api/expenses/categories");
  const requestId = useRef(crypto.randomUUID());
  const [form, setForm] = useState({ title: "", categoryId: "", expenseDate: "", amount: "", description: "", merchant: "", paymentMethod: "other" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Expenses" title="My expenses" description={`Drafts use ${mine.data?.currency || "the payroll"} currency. Submission waits until HR has saved an approval route. You cannot approve your own claim.`} />
      {mine.error ? <p className="text-sm text-rose-600">{mine.error}</p> : null}
      <Card className="grid gap-3 p-4">
        <Field label="Title"><Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
        <Field label="Category"><Select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}><option value="">Choose</option>{(categories.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Date"><Input type="date" value={form.expenseDate} onChange={(event) => setForm({ ...form, expenseDate: event.target.value })} /></Field>
        <Field label="Amount"><Input type="number" min={0} value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} /></Field>
        <Field label="Merchant"><Input value={form.merchant} onChange={(event) => setForm({ ...form, merchant: event.target.value })} /></Field>
        <Field label="Payment method"><Select value={form.paymentMethod} onChange={(event) => setForm({ ...form, paymentMethod: event.target.value })}>{["cash", "card", "upi", "bank", "other"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="Description"><Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field>
        {message ? <p className="text-sm text-rose-600">{message}</p> : null}
        <Button type="button" onClick={async () => { setMessage(""); try { const saved = await postJson<{ id: string; code: string }>("/api/expenses/claims", { title: form.title, clientRequestId: requestId.current, items: [{ categoryId: form.categoryId, expenseDate: form.expenseDate, amount: Number(form.amount), description: form.description, merchant: form.merchant, paymentMethod: form.paymentMethod, notes: "" }] }); toast(`Draft ${saved.code} saved.`); requestId.current = crypto.randomUUID(); await mine.reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save the draft."); } }}>Save draft</Button>
      </Card>
      <h2 className="font-semibold">My claims</h2>
      {mine.data && mine.data.items.length === 0 ? <EmptyState title="No claims" body="A saved draft appears here." /> : <ul className="space-y-2 text-sm">{(mine.data?.items ?? []).map((item) => <li key={item.id}><Link className="text-brand" href={`/employee/expenses/${item.id}`}>{item.code}</Link> {item.title} · {item.currency} {item.claimedAmount} <StatusBadge value={item.status} /> <StatusBadge value={item.paymentStatus} /></li>)}</ul>}
      <h2 className="font-semibold">Waiting for my review</h2>
      {(mine.data?.assigned ?? []).length === 0 ? <p className="text-sm text-muted">Claims appear here when you are the saved reporting manager for the claimant.</p> : <ul className="space-y-2 text-sm">{mine.data?.assigned.map((item) => <li key={item.id}><Link className="text-brand" href={`/employee/expenses/${item.id}`}>{item.code}</Link> {item.title}</li>)}</ul>}
    </div>
  );
}
