"use client";

import Link from "next/link";
import { useState } from "react";
import { useApiData } from "@/components/use-api";
import { EmptyState, Field, Input, PageHeader } from "@/components/ui";

export default function EmployeeKnowledgePage() {
  const [q, setQ] = useState("");
  const { data, error, loading } = useApiData<{ items: { id: string; title: string; category: string }[] }>(`/api/helpdesk/articles?q=${encodeURIComponent(q)}`);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="Knowledge base" description="Published articles only. Drafts and internal support notes stay with helpdesk staff." />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      <Field label="Search"><Input value={q} onChange={(event) => setQ(event.target.value)} /></Field>
      {loading ? <p className="text-sm text-muted">Loading articles…</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No published articles" body="Articles appear here after helpdesk publishes them." /> : <ul className="space-y-2 text-sm">{(data?.items ?? []).map((item) => <li key={item.id}><Link className="text-brand" href={`/employee/helpdesk/knowledge/${item.id}`}>{item.title}</Link> · {item.category}</li>)}</ul>}
    </div>
  );
}
