"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { postJson } from "@/lib/api";

export default function VendorsPage() {
  const { data, error, reload } = useApiData<{ items: { id: string; code: string; name: string; phone: string; email: string; vendorType: string; status: string }[] }>("/api/assets/vendors");
  const [form, setForm] = useState({ name: "", contact: "", phone: "", email: "", address: "", gst: "", vendorType: "hardware", notes: "", status: "active" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="Vendors" description="Vendor names must be unique. There was no existing vendor register to reuse." />
      <AssetNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Name"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
        <Field label="Type"><Select value={form.vendorType} onChange={(event) => setForm({ ...form, vendorType: event.target.value })}>{[["hardware", "Hardware supplier"], ["software", "Software supplier"], ["networking", "Networking vendor"], ["cctv", "CCTV vendor"], ["repair", "Repair service"], ["other", "Other"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
        <Field label="Contact"><Input value={form.contact} onChange={(event) => setForm({ ...form, contact: event.target.value })} /></Field>
        <Field label="Phone"><Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field>
        <Field label="Email"><Input value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field>
        <Field label="GST"><Input value={form.gst} onChange={(event) => setForm({ ...form, gst: event.target.value })} /></Field>
        <div><Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/assets/vendors", form); toast("Vendor saved."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save."); } }}>Save vendor</Button></div>
      </Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No vendors" body="Add a supplier before linking purchases or repairs." /> : <ul className="space-y-2 text-sm">{(data?.items ?? []).map((item) => <li key={item.id}>{item.code} · {item.name} · {item.vendorType} · {item.phone} <StatusBadge value={item.status} /></li>)}</ul>}
    </div>
  );
}
