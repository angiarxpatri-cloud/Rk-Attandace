"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";

type Ticket = { id: string; code: string; subject: string; status: string; priority: string; createdOn: string };
type Mine = { items: Ticket[]; assets: { assetId: string; assetCode: string; assetName: string }[] };

export default function EmployeeHelpdeskPage() {
  const { data, error, reload } = useApiData<Mine>("/api/helpdesk/mine");
  const categories = useApiData<{ items: { id: string; name: string; subcategories: string[] }[] }>("/api/helpdesk/categories");
  const requestId = useRef(crypto.randomUUID());
  const [form, setForm] = useState({ subject: "", description: "", categoryId: "", subcategory: "", priority: "medium", assetId: "" });
  const [message, setMessage] = useState("");
  const [created, setCreated] = useState("");
  const category = categories.data?.items.find((item) => item.id === form.categoryId);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="Raise a ticket" description="You can see only the tickets you submit. Assignee, internal notes, and other employees' assets are not available here." actions={<Link className="text-sm text-brand" href="/employee/helpdesk/knowledge">Knowledge base</Link>} />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      <Card className="grid gap-3 p-4">
        <Field label="Subject"><Input value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} /></Field>
        <Field label="Description"><Textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field>
        <Field label="Category"><Select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value, subcategory: "" })}><option value="">Choose</option>{(categories.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Subcategory"><Select value={form.subcategory} onChange={(event) => setForm({ ...form, subcategory: event.target.value })}><option value="">Choose</option>{(category?.subcategories ?? []).map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="Priority"><Select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{["low", "medium", "high", "critical"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="My asset"><Select value={form.assetId} onChange={(event) => setForm({ ...form, assetId: event.target.value })}><option value="">None</option>{(data?.assets ?? []).map((item) => <option key={item.assetId} value={item.assetId}>{item.assetCode} {item.assetName}</option>)}</Select></Field>
        {message ? <p className="text-sm text-rose-600">{message}</p> : null}
        {created ? <p className="text-sm">Ticket {created} was created.</p> : null}
        <Button type="button" onClick={async () => { setMessage(""); try { const saved = await postJson<{ code: string; duplicate: boolean }>("/api/helpdesk/tickets", { ...form, clientRequestId: requestId.current }); setCreated(saved.code); toast(saved.duplicate ? `Ticket ${saved.code} was already submitted.` : `Ticket ${saved.code} created.`); requestId.current = crypto.randomUUID(); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not submit the ticket."); } }}>Submit ticket</Button>
      </Card>
      <h2 className="font-semibold">My tickets</h2>
      {data && data.items.length === 0 ? <EmptyState title="No tickets yet" body="A submitted request stays in this list." /> : <ul className="space-y-2 text-sm">{(data?.items ?? []).map((item) => <li key={item.id}><Link className="text-brand" href={`/employee/helpdesk/${item.id}`}>{item.code}</Link> {item.subject} · {item.createdOn} <StatusBadge value={item.status} /> <StatusBadge value={item.priority} /></li>)}</ul>}
    </div>
  );
}
