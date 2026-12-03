"use client";

import { useState } from "react";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";

type Row = { id: string; code: string; subject: string; status: string; priority: string; departmentName: string; categoryName: string };
type Report = { summary: Row[]; open: Row[]; closed: Row[]; overdue: Row[]; reopened: Row[]; assets: Row[]; satisfaction: { count: number; average: number | null } };

export default function HelpdeskReportsPage() {
  const [filters, setFilters] = useState({ from: "", to: "", status: "", priority: "" });
  const query = new URLSearchParams(filters).toString();
  const report = useApiData<Report>(`/api/helpdesk/reports?${query}`);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="Helpdesk reports" description="The CSV contains ticket fields only. Internal notes are not exported." actions={<Button type="button" onClick={() => window.open(`/api/helpdesk/reports?${query}&format=csv`)}>Export CSV</Button>} />
      <HelpdeskNav />
      <Card className="grid gap-3 p-4 md:grid-cols-4">
        <Field label="From"><Input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></Field>
        <Field label="To"><Input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></Field>
        <Field label="Status"><Select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}><option value="">All</option>{["new", "open", "assigned", "in_progress", "resolved", "closed", "reopened"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Field label="Priority"><Select value={filters.priority} onChange={(event) => setFilters({ ...filters, priority: event.target.value })}><option value="">All</option>{["low", "medium", "high", "critical"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
      </Card>
      {report.error ? <p className="text-sm text-rose-600">{report.error}</p> : null}
      {report.data && report.data.summary.length === 0 ? <EmptyState title="No tickets in this filter" body="Submitted tickets appear in these reports." /> : null}
      {report.data ? (
        <div className="space-y-3 text-sm">
          <p>Satisfaction: {report.data.satisfaction.count === 0 ? "no feedback yet" : `${report.data.satisfaction.average} from ${report.data.satisfaction.count} ratings`}</p>
          <h2 className="font-semibold">Open</h2><ul>{report.data.open.map((item) => <li key={item.id}>{item.code} · {item.subject} · {item.status}</li>)}</ul>
          <h2 className="font-semibold">Closed</h2><ul>{report.data.closed.map((item) => <li key={item.id}>{item.code} · {item.subject}</li>)}</ul>
          <h2 className="font-semibold">Overdue</h2><ul>{report.data.overdue.map((item) => <li key={item.id}>{item.code} · {item.subject}</li>)}</ul>
          <h2 className="font-semibold">Reopened</h2><ul>{report.data.reopened.map((item) => <li key={item.id}>{item.code} · {item.subject}</li>)}</ul>
          <h2 className="font-semibold">Asset linked</h2><ul>{report.data.assets.map((item) => <li key={item.id}>{item.code} · {item.subject}</li>)}</ul>
        </div>
      ) : null}
    </div>
  );
}
