"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Audit = { id: string; code: string; name: string; status: string; auditor: string };
type Report = { verified: number; missing: { assetCode?: string }[]; mismatch: { assetCode?: string }[]; condition: { assetCode?: string; foundCondition?: string }[] };

export default function AuditsPage() {
  const audits = useApiData<{ items: Audit[] }>("/api/assets/audits");
  const assets = useApiData<{ items: { id: string; code: string; name: string }[] }>("/api/assets?page=0");
  const [name, setName] = useState("");
  const [selected, setSelected] = useState("");
  const [assetId, setAssetId] = useState("");
  const [result, setResult] = useState("verified");
  const [report, setReport] = useState<Report | null>(null);
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="Asset audits" description="Verification lines stay after the session is closed. Missing, location mismatch, and condition notes are counted from those lines." />
      <AssetNav />
      <Card className="flex flex-wrap gap-2 p-4"><Field label="Session name"><Input value={name} onChange={(event) => setName(event.target.value)} /></Field><Button type="button" onClick={async () => { const saved = await postJson<{ id: string }>("/api/assets/audits", { name, status: "in_progress" }); toast("Audit opened."); setSelected(saved.id); await audits.reload(); }}>Open audit</Button></Card>
      {audits.data && audits.data.items.length === 0 ? <EmptyState title="No audits" body="Open a session before scanning or searching assets." /> : <ul className="space-y-1 text-sm">{(audits.data?.items ?? []).map((item) => <li key={item.id}><button className="text-brand" type="button" onClick={async () => { setSelected(item.id); setReport(await api<Report>(`/api/assets/audits/${item.id}`)); }}>{item.code} · {item.name} · {item.status}</button></li>)}</ul>}
      {selected ? (
        <Card className="grid gap-3 p-4 md:grid-cols-3">
          <Field label="Asset"><Select value={assetId} onChange={(event) => setAssetId(event.target.value)}><option value="">Choose</option>{(assets.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.code} {item.name}</option>)}</Select></Field>
          <Field label="Result"><Select value={result} onChange={(event) => setResult(event.target.value)}><option value="verified">Verified</option><option value="missing">Missing</option><option value="mismatch">Location mismatch</option></Select></Field>
          <div className="self-end"><Button type="button" onClick={async () => { await api(`/api/assets/audits/${selected}`, { method: "PATCH", body: JSON.stringify({ assetId, result, status: "in_progress" }) }); toast("Verification saved."); setReport(await api<Report>(`/api/assets/audits/${selected}`)); }}>Save line</Button></div>
          {report ? <div className="text-sm md:col-span-3"><p>Verified {report.verified}. Missing {report.missing.length}. Location mismatch {report.mismatch.length}. Condition notes {report.condition.length}.</p><Button type="button" onClick={async () => { await api(`/api/assets/audits/${selected}`, { method: "PATCH", body: JSON.stringify({ status: "completed" }) }); toast("Audit closed."); await audits.reload(); }}>Close audit</Button></div> : null}
        </Card>
      ) : null}
    </div>
  );
}
