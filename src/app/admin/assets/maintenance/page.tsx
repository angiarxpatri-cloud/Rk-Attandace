"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Row = { id: string; code: string; assetId: string; assetCode: string; issue: string; reportedDate: string; technician: string; vendorId: string; priority: string; maintenanceType: string; startDate: string; completionDate: string; repairCost: number | null; work: string; parts: string; status: string; downtimeDays: number | null };

export default function MaintenancePage() {
  const assets = useApiData<{ items: { id: string; code: string; name: string }[] }>("/api/assets?page=0");
  const vendors = useApiData<{ items: { id: string; name: string }[] }>("/api/assets/vendors");
  const list = useApiData<{ items: Row[] }>("/api/assets/maintenance");
  const [form, setForm] = useState({ assetId: "", issue: "", reportedDate: "", technician: "", vendorId: "", priority: "normal", maintenanceType: "corrective", startDate: "", completionDate: "", repairCost: "", work: "", parts: "", status: "open", resultingCondition: "" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="Maintenance" description="Closing a request with a damaged or non-functional result leaves the asset unavailable. Downtime is the number of days between the start and completion dates." />
      <AssetNav />
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Asset"><Select value={form.assetId} onChange={(event) => setForm({ ...form, assetId: event.target.value })}><option value="">Choose</option>{(assets.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.code} {item.name}</option>)}</Select></Field>
        <Field label="Type"><Select value={form.maintenanceType} onChange={(event) => setForm({ ...form, maintenanceType: event.target.value })}>{["preventive", "corrective", "emergency", "inspection"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="Issue"><Textarea value={form.issue} onChange={(event) => setForm({ ...form, issue: event.target.value })} /></Field>
        <Field label="Reported"><Input type="date" value={form.reportedDate} onChange={(event) => setForm({ ...form, reportedDate: event.target.value })} /></Field>
        <Field label="Technician"><Input value={form.technician} onChange={(event) => setForm({ ...form, technician: event.target.value })} /></Field>
        <Field label="Vendor"><Select value={form.vendorId} onChange={(event) => setForm({ ...form, vendorId: event.target.value })}><option value="">None</option>{(vendors.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Priority"><Select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{["low", "normal", "high", "urgent"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="Status"><Select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>{["open", "assigned", "in_progress", "waiting_for_parts", "completed", "cancelled"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Field label="Repair cost"><Input type="number" min={0} value={form.repairCost} onChange={(event) => setForm({ ...form, repairCost: event.target.value })} /></Field>
        <Field label="Resulting condition"><Input value={form.resultingCondition} onChange={(event) => setForm({ ...form, resultingCondition: event.target.value })} placeholder="good, damaged, non_functional" /></Field>
        <div><Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/assets/maintenance", { ...form, repairCost: form.repairCost === "" ? null : Number(form.repairCost) }); toast("Maintenance saved."); await list.reload(); } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save."); } }}>Save request</Button></div>
      </Card>
      {list.data && list.data.items.length === 0 ? <EmptyState title="No maintenance" body="Open a request when an asset needs work." /> : <ul className="space-y-2 text-sm">{(list.data?.items ?? []).map((item) => <li key={item.id} className="flex flex-wrap items-center gap-2">{item.code} · {item.assetCode} · {item.issue} · cost {item.repairCost ?? "—"} · downtime {item.downtimeDays ?? "—"} <StatusBadge value={item.status} />{item.status !== "completed" && item.status !== "cancelled" ? <Button type="button" onClick={async () => { await api(`/api/assets/maintenance/${item.id}`, { method: "PATCH", body: JSON.stringify({ ...item, status: "completed", resultingCondition: "", repairCost: item.repairCost }) }); toast("Maintenance closed. Set a resulting condition on a new update if the asset should change status."); await list.reload(); }}>Mark completed</Button> : null}</li>)}</ul>}
    </div>
  );
}
