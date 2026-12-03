"use client";

import Link from "next/link";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { useApiData } from "@/components/use-api";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui";

type Row = { id: string; code: string; subject: string; status: string; priority: string; requesterName: string };

export default function AssignedPage() {
  const { data, error, loading } = useApiData<{ items: Row[] }>("/api/helpdesk/tickets?mine=1");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="Assigned to me" description="Tickets whose assignee is this login or the employee linked to it." />
      <HelpdeskNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading assignments…</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="Nothing assigned" body="Tickets appear here after they are assigned to you." /> : <ul className="space-y-2 text-sm">{(data?.items ?? []).map((item) => <li key={item.id}><Link className="text-brand" href={`/admin/helpdesk/tickets/${item.id}`}>{item.code}</Link> {item.subject} · {item.requesterName} <StatusBadge value={item.status} /> <StatusBadge value={item.priority} /></li>)}</ul>}
    </div>
  );
}
