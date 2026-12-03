"use client";

import Link from "next/link";
import { useState } from "react";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";

type Row = { id: string; code: string; subject: string; requesterName: string; categoryName: string; priority: string; status: string; assigneeName: string; createdOn: string; slaState: string };
type Payload = { items: Row[]; total: number; page: number };

export default function TicketsPage() {
  const [filters, setFilters] = useState({ q: "", status: "", priority: "", from: "", to: "", sort: "" });
  const query = new URLSearchParams(filters).toString();
  const { data, error, loading } = useApiData<Payload>(`/api/helpdesk/tickets?${query}`);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="All tickets" description="Search and filters read stored tickets. Employees cannot open this list." />
      <HelpdeskNav />
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Field label="Search"><Input value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} placeholder="Code, subject, person" /></Field>
        <Field label="Status"><Select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All</option>{["new", "open", "assigned", "in_progress", "pending_employee", "pending_vendor", "resolved", "closed", "reopened", "cancelled"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Field label="Priority"><Select value={filters.priority} onChange={(event) => setFilters({ ...filters, priority: event.target.value })}><option value="">All</option>{["low", "medium", "high", "critical"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="From"><Input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></Field>
        <Field label="To"><Input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></Field>
        <Field label="Sort"><Select value={filters.sort} onChange={(event) => setFilters({ ...filters, sort: event.target.value })}><option value="">Newest</option><option value="priority">Priority</option><option value="status">Status</option></Select></Field>
      </Card>
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading tickets…</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No tickets" body="Submitted requests appear in this register." /> : (
        <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="text-muted"><tr><th className="py-2">Ticket</th><th>Requester</th><th>Category</th><th>Priority</th><th>Status</th><th>SLA</th></tr></thead><tbody>{(data?.items ?? []).map((item) => <tr key={item.id} className="border-t border-line"><td className="py-2"><Link className="text-brand" href={`/admin/helpdesk/tickets/${item.id}`}>{item.code}</Link> {item.subject}</td><td>{item.requesterName}</td><td>{item.categoryName}</td><td><StatusBadge value={item.priority} /></td><td><StatusBadge value={item.status} /></td><td>{item.slaState.replaceAll("_", " ")}</td></tr>)}</tbody></table></div>
      )}
      {data ? <p className="text-sm text-muted">{data.total} tickets. Showing page {data.page + 1}.</p> : null}
    </div>
  );
}
