"use client";

import Link from "next/link";
import { PerformanceNav } from "@/components/performance-nav";
import { useApiData } from "@/components/use-api";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui";

type Review = { id: string; employeeName: string; departmentName: string; cycleName: string; managerName: string; selfStatus: string; managerStatus: string; hrStatus: string; overallScore: number | null; finalRatingLabel: string };

export default function ReviewsPage() {
  const { data, error, loading } = useApiData<{ items: Review[] }>("/api/performance/reviews?scope=all");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Performance" title="Appraisals" description="Each row is one employee in one review cycle. Salary proposals stay on the appraisal page and are visible to HR only." />
      <PerformanceNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading appraisals…</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No appraisals" body="Activate a review cycle to create one appraisal per eligible employee." /> : null}
      {data && data.items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-muted"><tr><th className="py-2">Employee</th><th>Cycle</th><th>Self</th><th>Manager</th><th>HR</th><th>Score</th></tr></thead>
            <tbody>{data.items.map((item) => <tr key={item.id} className="border-t border-line"><td className="py-2"><Link className="font-medium text-brand" href={`/admin/performance/reviews/${item.id}`}>{item.employeeName}</Link><div className="text-xs text-muted">{item.departmentName || "No department"} · {item.managerName || "No reviewer"}</div></td><td>{item.cycleName}</td><td><StatusBadge value={item.selfStatus} /></td><td><StatusBadge value={item.managerStatus} /></td><td><StatusBadge value={item.hrStatus} /></td><td>{item.overallScore ?? "—"} {item.finalRatingLabel}</td></tr>)}</tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
