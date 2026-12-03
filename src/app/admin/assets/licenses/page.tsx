"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type License = { id: string; code: string; software: string; licenseType: string; licenseKey: string; seats: number; assigned: number; available: number; expiry: string; status: string };
type Assignment = { id: string; licenseId: string; employeeId: string; assetId: string; status: string };

export default function LicensesPage() {
  const { data, error, reload } = useApiData<{ items: License[]; assignments: Assignment[] }>("/api/assets/licenses");
  const employees = useApiData<{ items: { id: string; fullName: string }[] }>("/api/employees?status=active");
  const [form, setForm] = useState({ software: "", publisher: "", licenseType: "subscription", licenseKey: "", purchaseDate: "", expiry: "", renewal: "", seats: 1, vendorId: "", cost: "", status: "active" });
  const [assign, setAssign] = useState({ licenseId: "", employeeId: "", assetId: "" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="Software licenses" description="Employees never receive license keys. A super admin sees the full key. An HR admin sees only the last four characters." />
      <AssetNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Software"><Input value={form.software} onChange={(event) => setForm({ ...form, software: event.target.value })} /></Field>
        <Field label="Publisher"><Input value={form.publisher} onChange={(event) => setForm({ ...form, publisher: event.target.value })} /></Field>
        <Field label="Type"><Select value={form.licenseType} onChange={(event) => setForm({ ...form, licenseType: event.target.value })}>{["subscription", "perpetual", "user", "device", "volume", "trial"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="License key"><Input value={form.licenseKey} onChange={(event) => setForm({ ...form, licenseKey: event.target.value })} /></Field>
        <Field label="Seats"><Input type="number" min={1} value={form.seats} onChange={(event) => setForm({ ...form, seats: Number(event.target.value) })} /></Field>
        <Field label="Expiry"><Input type="date" value={form.expiry} onChange={(event) => setForm({ ...form, expiry: event.target.value })} /></Field>
        <Field label="Cost"><Input type="number" min={0} value={form.cost} onChange={(event) => setForm({ ...form, cost: event.target.value })} /></Field>
        <div><Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/assets/licenses", { ...form, cost: form.cost === "" ? null : Number(form.cost) }); toast("License saved."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save."); } }}>Save license</Button></div>
      </Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No licenses" body="Add a license before assigning a seat." /> : (data?.items ?? []).map((item) => (
        <Card key={item.id} className="space-y-2 p-4 text-sm">
          <p className="font-medium">{item.software} · {item.code} <StatusBadge value={item.status} /></p>
          <p>Key {item.licenseKey || "not stored"} · seats {item.assigned}/{item.seats} · available {item.available} · expiry {item.expiry || "none"}</p>
          <div className="flex flex-wrap gap-2">
            <Select aria-label="Employee" value={assign.licenseId === item.id ? assign.employeeId : ""} onChange={(event) => setAssign({ licenseId: item.id, employeeId: event.target.value, assetId: "" })}><option value="">Employee</option>{(employees.data?.items ?? []).map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}</Select>
            <Button type="button" onClick={async () => { await postJson(`/api/assets/licenses/${item.id}/assign`, { employeeId: assign.licenseId === item.id ? assign.employeeId : "", assetId: "" }); toast("Seat assigned."); await reload(); }}>Assign seat</Button>
            {(data?.assignments ?? []).filter((row) => row.licenseId === item.id && row.status === "assigned").map((row) => <Button key={row.id} type="button" onClick={async () => { await api(`/api/assets/licenses/assignments/${row.id}/revoke`, { method: "POST" }); toast("Seat revoked."); await reload(); }}>Revoke {row.employeeId || row.assetId}</Button>)}
          </div>
        </Card>
      ))}
    </div>
  );
}
