"use client";

import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui";

type Row = { employeeId: string; name: string; status: string; pending: number; overdue: number; damaged: number; items: { id: string; assetCode: string; displayStatus: string }[] };

export default function ClearancePage() {
  const { data, error, loading } = useApiData<{ items: Row[] }>("/api/assets/clearance");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="Asset clearance" description="This list shows inactive or terminated employees with open assets, and anyone with an overdue allocation. It does not change employment status. Approving a resignation does not return these assets." />
      <AssetNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading clearance…</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No pending clearance" body="Open allocations for people who are leaving, or overdue returns, appear here." /> : (data?.items ?? []).map((item) => (
        <div key={item.employeeId} className="space-y-2 rounded-2xl border border-line p-4 text-sm">
          <p className="font-medium">{item.name} <StatusBadge value={item.status} /></p>
          <p>Pending {item.pending} · overdue {item.overdue} · damaged or lost {item.damaged}</p>
          <ul>{item.items.map((asset) => <li key={asset.id}>{asset.assetCode} · {asset.displayStatus}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}
