"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ExpenseNav } from "@/components/expense-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, StatusBadge } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Settings = { route: string; managerThreshold: number | null; overdueDays: number | null; currency: string };

export default function ExpenseSettingsPage() {
  const settings = useApiData<Settings>("/api/expenses/settings");
  const categories = useApiData<{ items: { id: string; name: string; status: string; receiptRequired: boolean; limitAmount: number | null }[] }>("/api/expenses/categories");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const current = settings.data;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Expenses" title="Expense settings" description="No approval route, limit, or overdue window is installed. Claims cannot be submitted until a route is saved. Currency follows the payroll policy." />
      <ExpenseNav />
      {current ? <Card className="space-y-2 p-4 text-sm"><p>Currency: {current.currency}</p><p>Route: {current.route || "not saved"}</p><p>Manager threshold: {current.managerThreshold ?? "not set"}</p><p>Overdue days: {current.overdueDays ?? "not set"}</p><Button type="button" onClick={async () => { await api("/api/expenses/settings", { method: "PUT", body: JSON.stringify({ route: "hr", managerThreshold: current.managerThreshold, overdueDays: current.overdueDays }) }); toast("HR approval route saved."); await settings.reload(); }}>Use HR approval only</Button></Card> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Category"><Input value={name} onChange={(event) => setName(event.target.value)} /></Field>
        {message ? <p className="text-sm text-rose-600 md:col-span-2">{message}</p> : null}
        <div className="flex gap-2 md:col-span-2">
          <Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/expenses/categories", { name, receiptRequired: false, limitAmount: null, departmentIds: [], status: "active" }); setName(""); toast("Category saved."); await categories.reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save."); } }}>Save category</Button>
          <Button type="button" onClick={async () => { await postJson("/api/expenses/categories/defaults", {}); toast("Standard categories checked."); await categories.reload(); }}>Add standard categories</Button>
        </div>
      </Card>
      {categories.data && categories.data.items.length === 0 ? <EmptyState title="No categories" body="Add a category or the standard list before employees draft claims." /> : <ul className="space-y-1 text-sm">{(categories.data?.items ?? []).map((item) => <li key={item.id}>{item.name} · receipt {item.receiptRequired ? "required" : "optional"} · limit {item.limitAmount ?? "none"} <StatusBadge value={item.status} /></li>)}</ul>}
    </div>
  );
}
