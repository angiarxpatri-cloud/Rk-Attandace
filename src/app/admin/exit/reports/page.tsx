"use client";

import { ExitNav } from "@/components/exit-nav";
import { useApiData } from "@/components/use-api";
import { Button, EmptyState, PageHeader, StatusBadge } from "@/components/ui";

type Row = { id: string; code: string; employeeName: string; departmentName: string; status: string; proposedLastWorkingDay: string };

export default function ExitReportsPage() {
  const report = useApiData<{ rows: Row[] }>("/api/exit/reports");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Exit" title="Exit reports" description="The export lists resignation requests for HR. It does not include interview notes or settlement lines." actions={<Button type="button" onClick={() => window.open("/api/exit/reports?format=csv")}>Export CSV</Button>} />
      <ExitNav />
      {report.error ? <p className="text-sm text-rose-600">{report.error}</p> : null}
      {report.data && report.data.rows.length === 0 ? <EmptyState title="No resignations" body="Reports fill in after a request is stored." /> : <ul className="space-y-1 text-sm">{(report.data?.rows ?? []).map((item) => <li key={item.id}>{item.code} · {item.employeeName} · {item.departmentName} · {item.proposedLastWorkingDay} <StatusBadge value={item.status} /></li>)}</ul>}
    </div>
  );
}
