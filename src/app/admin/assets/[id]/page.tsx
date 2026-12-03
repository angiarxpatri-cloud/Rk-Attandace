"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Payload = {
  asset: { id: string; code: string; name: string; brand: string; model: string; serialNumber: string; status: string; condition: string; location: string; purchaseCost: number | null; warrantyExpiry: string; shared: boolean; notes: string };
  allocations: { id: string; code: string; employeeName: string; status: string; displayStatus: string; allocationDate: string }[];
  maintenance: { id: string; code: string; issue: string; status: string; repairCost: number | null; downtimeDays: number | null }[];
  files: { id: string; name: string; kind: string }[];
};

export default function AssetDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, error, reload } = useApiData<Payload>(params.id ? `/api/assets/${params.id}` : null);
  const employees = useApiData<{ items: { id: string; fullName: string }[] }>("/api/employees?status=active");
  const [allocation, setAllocation] = useState({ employeeId: "", allocationDate: "", expectedReturn: "", issueCondition: "", accessories: "", remarks: "" });
  const [ret, setRet] = useState({ allocationId: "", returnDate: "", condition: "good", accessoriesReturned: "", damage: "", remarks: "" });
  const [disposal, setDisposal] = useState({ reason: "end_of_life", condition: "", method: "retired", disposalDate: "", notes: "" });
  const [fileKind, setFileKind] = useState("invoice");
  const [message, setMessage] = useState("");
  if (error) return <p className="text-sm text-rose-600">{error}</p>;
  if (!data) return <p className="text-sm text-muted">Loading asset…</p>;
  const asset = data.asset;
  return (
    <div className="space-y-6">
      <AssetNav />
      <PageHeader eyebrow={asset.code} title={asset.name} description={`${asset.brand} ${asset.model} · Serial ${asset.serialNumber || "not recorded"} · ${asset.location || "No location"}`} actions={<Link className="text-sm text-brand" href="/admin/assets/register">Register</Link>} />
      <div className="flex flex-wrap gap-2"><StatusBadge value={asset.status} />{asset.shared ? <StatusBadge value="active" label="Shared" /> : null}</div>
      <Card className="grid gap-4 p-4 md:grid-cols-[180px_1fr]">
        <Image src={`/api/assets/${asset.id}/qr`} alt="Asset QR code" width={160} height={160} unoptimized className="h-40 w-40 bg-white p-2" />
        <div className="text-sm"><p>Purchase cost: {asset.purchaseCost ?? "Not recorded"}</p><p>Warranty expiry: {asset.warrantyExpiry || "Not recorded"}</p><p>Condition: {asset.condition || "Not recorded"}</p><p className="text-muted">{asset.notes}</p><a className="text-brand" href={`/api/assets/${asset.id}/qr`} download>Download QR</a><p className="mt-2 text-muted">The code links to an opaque asset reference. It does not contain employee, cost, or license data.</p></div>
      </Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Allocate</h2>
        <Field label="Employee"><Select value={allocation.employeeId} onChange={(event) => setAllocation({ ...allocation, employeeId: event.target.value })}><option value="">Choose</option>{(employees.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}</Select></Field>
        <Field label="Allocation date"><Input type="date" value={allocation.allocationDate} onChange={(event) => setAllocation({ ...allocation, allocationDate: event.target.value })} /></Field>
        <Field label="Expected return"><Input type="date" value={allocation.expectedReturn} onChange={(event) => setAllocation({ ...allocation, expectedReturn: event.target.value })} /></Field>
        <Field label="Issue condition"><Input value={allocation.issueCondition} onChange={(event) => setAllocation({ ...allocation, issueCondition: event.target.value })} /></Field>
        <Field label="Accessories"><Input value={allocation.accessories} onChange={(event) => setAllocation({ ...allocation, accessories: event.target.value })} /></Field>
        <Field label="Remarks"><Textarea value={allocation.remarks} onChange={(event) => setAllocation({ ...allocation, remarks: event.target.value })} /></Field>
        <Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/assets/allocations", { ...allocation, assetId: asset.id }); toast("Allocation created."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not allocate."); } }}>Allocate</Button>
      </Card>
      <Card className="p-4 text-sm"><h2 className="font-semibold">Allocation history</h2><ul className="mt-2 space-y-2">{data.allocations.map((item) => <li key={item.id}>{item.code} · {item.employeeName} · {item.allocationDate} · {item.displayStatus} {item.status === "pending" ? <Button type="button" onClick={async () => { await postJson(`/api/assets/allocations/${item.id}/confirm`, {}); toast("Allocation confirmed."); await reload(); }}>Confirm</Button> : null}</li>)}</ul></Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Return</h2>
        <Field label="Allocation"><Select value={ret.allocationId} onChange={(event) => setRet({ ...ret, allocationId: event.target.value })}><option value="">Choose</option>{data.allocations.filter((item) => item.status === "pending" || item.status === "allocated").map((item) => <option key={item.id} value={item.id}>{item.code} · {item.employeeName}</option>)}</Select></Field>
        <Field label="Return date"><Input type="date" value={ret.returnDate} onChange={(event) => setRet({ ...ret, returnDate: event.target.value })} /></Field>
        <Field label="Condition"><Select value={ret.condition} onChange={(event) => setRet({ ...ret, condition: event.target.value })}>{["excellent", "good", "fair", "damaged", "non_functional", "incomplete"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Field label="Accessories returned"><Input value={ret.accessoriesReturned} onChange={(event) => setRet({ ...ret, accessoriesReturned: event.target.value })} /></Field>
        <Field label="Damage"><Textarea value={ret.damage} onChange={(event) => setRet({ ...ret, damage: event.target.value })} /></Field>
        <Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/assets/returns", ret); toast("Return recorded."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not return the asset."); } }}>Confirm return</Button>
        <p className="text-xs text-muted md:col-span-2">Damaged and non-functional returns stay out of available stock. An incomplete return goes to maintenance.</p>
      </Card>
      <Card className="p-4 text-sm"><h2 className="font-semibold">Maintenance</h2>{data.maintenance.map((item) => <p key={item.id}>{item.code} · {item.issue} · {item.status} · cost {item.repairCost ?? "—"} · downtime {item.downtimeDays ?? "—"} days</p>)}</Card>
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Disposal</h2>
        <Field label="Reason"><Select value={disposal.reason} onChange={(event) => setDisposal({ ...disposal, reason: event.target.value })}>{["end_of_life", "beyond_repair", "obsolete", "lost", "sold", "donated", "other"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select></Field>
        <Field label="Method"><Select value={disposal.method} onChange={(event) => setDisposal({ ...disposal, method: event.target.value })}>{["retired", "sold", "donated", "scrapped", "other"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="Date"><Input type="date" value={disposal.disposalDate} onChange={(event) => setDisposal({ ...disposal, disposalDate: event.target.value })} /></Field>
        <Field label="Notes"><Input value={disposal.notes} onChange={(event) => setDisposal({ ...disposal, notes: event.target.value })} /></Field>
        <Button type="button" onClick={async () => { setMessage(""); try { const saved = await postJson<{ id: string }>("/api/assets/disposals", { ...disposal, assetId: asset.id, condition: asset.condition }); await postJson(`/api/assets/disposals/${saved.id}/approve`, {}); toast("Disposal approved. History remains."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not dispose of the asset."); } }}>Approve disposal</Button>
      </Card>
      <Card className="space-y-2 p-4"><h2 className="font-semibold">Files</h2><p className="text-sm text-muted">Use this for the invoice, the issue acknowledgement, the return inspection, the warranty, or the disposal document. The file is stored privately and opens through a short-lived link.</p>{data.files.map((file) => <button key={file.id} className="block text-sm text-brand" type="button" onClick={async () => { const result = await api<{ url: string }>(`/api/assets/files/${file.id}`); window.open(result.url, "_blank", "noopener"); }}>{file.kind}: {file.name}</button>)}<Select aria-label="File kind" value={fileKind} onChange={(event) => setFileKind(event.target.value)}>{["invoice", "acknowledgement", "inspection", "warranty", "disposal"].map((item) => <option key={item} value={item}>{item}</option>)}</Select><input aria-label="Asset file" type="file" onChange={async (event) => { const file = event.target.files?.[0]; if (!file) return; const body = new FormData(); body.set("file", file); body.set("kind", fileKind); await api(`/api/assets/${asset.id}/files`, { method: "POST", body }); toast("File uploaded."); await reload(); }} /></Card>
    </div>
  );
}
