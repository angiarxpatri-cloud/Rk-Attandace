"use client";

import Link from "next/link";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { useApiData } from "@/components/use-api";
import { EmptyState, PageHeader } from "@/components/ui";

type Row = { id: string; code: string; subject: string; status: string };

const COLUMNS = ["new", "open", "assigned", "in_progress", "pending_employee", "pending_vendor", "resolved", "reopened", "closed", "cancelled"];

export default function PipelinePage() {
  const { data, error, loading } = useApiData<{ items: Row[] }>("/api/helpdesk/tickets?page=0");
  const items = data?.items ?? [];
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="Ticket pipeline" description="The first page of tickets, grouped by the status stored on each record." />
      <HelpdeskNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading pipeline…</p> : null}
      {data && items.length === 0 ? <EmptyState title="No tickets" body="The pipeline fills as requests are submitted." /> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">{COLUMNS.map((status) => <section key={status} className="rounded-2xl border border-line p-3 text-sm"><h2 className="font-medium capitalize">{status.replaceAll("_", " ")}</h2><ul className="mt-2 space-y-2">{items.filter((item) => item.status === status).map((item) => <li key={item.id}><Link className="text-brand" href={`/admin/helpdesk/tickets/${item.id}`}>{item.code}</Link> {item.subject}</li>)}</ul></section>)}</div>
      )}
    </div>
  );
}
