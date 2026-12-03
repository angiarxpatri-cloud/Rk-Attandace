"use client";

import Link from "next/link";
import { ExitNav } from "@/components/exit-nav";
import { useApiData } from "@/components/use-api";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui";

type Row = { id: string; code: string; employeeName: string; departmentName: string; status: string; proposedLastWorkingDay: string; approvedLastWorkingDay: string; shortNotice: boolean };

export default function ExitRequestsPage() {
  const { data, error, loading } = useApiData<{ items: Row[] }>("/api/exit/requests");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Exit" title="Resignation requests" description="A short proposed date is flagged when a notice period is saved. It is not rejected automatically." />
      <ExitNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading requests…</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No resignations" body="Employee requests appear here." /> : <ul className="space-y-2 text-sm">{(data?.items ?? []).map((item) => <li key={item.id}><Link className="text-brand" href={`/admin/exit/${item.id}`}>{item.code}</Link> {item.employeeName} · {item.departmentName || "No department"} · proposed {item.proposedLastWorkingDay || "—"} · approved {item.approvedLastWorkingDay || "—"} {item.shortNotice ? "· shorter than the saved notice" : ""} <StatusBadge value={item.status} /></li>)}</ul>}
    </div>
  );
}
