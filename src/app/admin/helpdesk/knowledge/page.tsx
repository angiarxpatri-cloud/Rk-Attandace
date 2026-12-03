"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";

export default function KnowledgePage() {
  const [q, setQ] = useState("");
  const { data, error, reload } = useApiData<{ items: { id: string; code: string; title: string; status: string; category: string }[] }>(`/api/helpdesk/articles?q=${encodeURIComponent(q)}`);
  const [form, setForm] = useState({ title: "", category: "", content: "", status: "draft" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="Knowledge base" description="Drafts stay with helpdesk staff. Employees see published articles only. Example topics such as office Wi-Fi are not created automatically." />
      <HelpdeskNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      <Card className="grid gap-3 p-4">
        <Field label="Title"><Input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></Field>
        <Field label="Category"><Input value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} /></Field>
        <Field label="Content"><Textarea value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} /></Field>
        <Field label="Status"><Select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="draft">Draft</option><option value="published">Published</option></Select></Field>
        {message ? <p className="text-sm text-rose-600">{message}</p> : null}
        <Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/helpdesk/articles", form); toast("Article saved."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save."); } }}>Save article</Button>
      </Card>
      <Field label="Search"><Input value={q} onChange={(event) => setQ(event.target.value)} /></Field>
      {data && data.items.length === 0 ? <EmptyState title="No articles" body="Publish an article when employees should be able to read it." /> : <ul className="space-y-2 text-sm">{(data?.items ?? []).map((item) => <li key={item.id}><Link className="text-brand" href={`/admin/helpdesk/knowledge/${item.id}`}>{item.code}</Link> {item.title} · {item.category} <StatusBadge value={item.status} /></li>)}</ul>}
    </div>
  );
}
