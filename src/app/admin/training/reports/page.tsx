"use client";

import { TrainingNav } from "@/components/training-nav";
import { useApiData } from "@/components/use-api";
import { Button, EmptyState, PageHeader, StatusBadge } from "@/components/ui";

type Row = { id: string; code: string; employeeName: string; departmentName: string; courseTitle: string; status: string; percent: number; overdue: boolean; mandatory: boolean };

export default function TrainingReportsPage() {
  const report = useApiData<{ rows: Row[] }>("/api/training/reports");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Training" title="Training reports" description="The export lists enrollments visible to HR. It does not include assessment answers or file paths. Reported watch time is not shown because the player cannot prove it." actions={<Button type="button" onClick={() => window.open("/api/training/reports?format=csv")}>Export CSV</Button>} />
      <TrainingNav />
      {report.error ? <p className="text-sm text-rose-600">{report.error}</p> : null}
      {report.data && report.data.rows.length === 0 ? <EmptyState title="No enrollments" body="Reports fill in after someone is enrolled." /> : <ul className="space-y-1 text-sm">{(report.data?.rows ?? []).map((item) => <li key={item.id}>{item.code} · {item.employeeName} · {item.departmentName || "No department"} · {item.courseTitle} · {item.percent}% {item.overdue ? "· overdue" : ""} {item.mandatory ? "· mandatory" : ""} <StatusBadge value={item.status} /></li>)}</ul>}
    </div>
  );
}
