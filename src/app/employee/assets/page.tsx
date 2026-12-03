"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, PageHeader, StatusBadge } from "@/components/ui";
import { postJson } from "@/lib/api";

type Item = { id: string; assetCode: string; assetName: string; brand: string; model: string; serialNumber: string; allocationDate: string; expectedReturn: string; accessories: string; issueCondition: string; acknowledgementStatus: string; displayStatus: string };

export default function EmployeeAssetsPage() {
  const { data, error, loading, reload } = useApiData<{ items: Item[] }>("/api/assets/mine");
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="My assets" description="These are the assets currently allocated to you. Purchase cost, vendor, and license keys are not shown." />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      {loading ? <p className="text-sm text-muted">Loading your assets…</p> : null}
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No assets allocated" body="Assigned equipment appears here after HR allocates it." /> : (data?.items ?? []).map((item) => (
        <Card key={item.id} className="space-y-2 p-4 text-sm">
          <p className="font-medium">{item.assetName} · {item.assetCode}</p>
          <p>{item.brand} {item.model} · serial {item.serialNumber || "not recorded"}</p>
          <p>Allocated {item.allocationDate}{item.expectedReturn ? ` · return by ${item.expectedReturn}` : ""}</p>
          <p>Condition at issue: {item.issueCondition || "not recorded"}</p>
          <p>Accessories: {item.accessories || "none recorded"}</p>
          <StatusBadge value={item.displayStatus} /> <StatusBadge value={item.acknowledgementStatus} />
          {item.acknowledgementStatus !== "acknowledged" ? <Button type="button" onClick={async () => { setMessage(""); try { await postJson(`/api/assets/allocations/${item.id}/acknowledge`, {}); toast("Acknowledgement recorded."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not acknowledge."); } }}>Acknowledge</Button> : null}
        </Card>
      ))}
    </div>
  );
}
