"use client";

import Link from "next/link";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui";

type Row = { id: string; code: string; assetId: string; assetCode: string; assetName: string; employeeName: string; allocationDate: string; expectedReturn: string; displayStatus: string; acknowledgementStatus: string };

export default function AllocationsPage() {
  const { data, error, loading } = useApiData<{ items: Row[] }>("/api/assets/allocations");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="Allocations" description="An asset that is not marked shared can have one open allocation. Overdue is calculated from the expected return date." />
      <AssetNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading allocations…</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No allocations" body="Allocate an available asset from its detail page." /> : (
        <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="text-muted"><tr><th className="py-2">Allocation</th><th>Asset</th><th>Employee</th><th>Dates</th><th>Status</th></tr></thead><tbody>{(data?.items ?? []).map((item) => <tr key={item.id} className="border-t border-line"><td className="py-2">{item.code}</td><td><Link className="text-brand" href={`/admin/assets/${item.assetId}`}>{item.assetCode}</Link> {item.assetName}</td><td>{item.employeeName}</td><td>{item.allocationDate} {item.expectedReturn ? `to ${item.expectedReturn}` : ""}</td><td><StatusBadge value={item.displayStatus} /> <span className="text-xs text-muted">{item.acknowledgementStatus}</span></td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}
