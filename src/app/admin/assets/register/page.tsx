"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";

type Asset = { id: string; code: string; name: string; categoryName: string; serialNumber: string; status: string; location: string };
type List = { items: Asset[]; total: number; page: number };

export default function RegisterPage() {
  const [query, setQuery] = useState({ q: "", status: "", page: 0 });
  const params = new URLSearchParams({ q: query.q, status: query.status, page: String(query.page) });
  const list = useApiData<List>(`/api/assets?${params.toString()}`);
  const options = useApiData<{ items: { id: string; name: string }[] }>("/api/assets/categories");
  const departments = useApiData<{ departments: { id: string; name: string }[] }>("/api/org");
  const vendors = useApiData<{ items: { id: string; name: string }[] }>("/api/assets/vendors");
  const [form, setForm] = useState({ name: "", categoryId: "", assetType: "", brand: "", model: "", serialNumber: "", manufacturer: "", purchaseDate: "", purchaseCost: "", vendorId: "", invoiceNumber: "", warrantyStart: "", warrantyExpiry: "", warrantyProvider: "", warrantyReference: "", location: "", departmentId: "", condition: "", shared: false, notes: "" });
  const [message, setMessage] = useState("");
  const departmentItems = departments.data?.departments ?? [];

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      await postJson("/api/assets", { ...form, purchaseCost: form.purchaseCost === "" ? null : Number(form.purchaseCost) });
      toast("Asset registered.");
      await list.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not register the asset.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="Asset register" description="Serial number and invoice are optional. A non-empty serial number must be unique. Shared assets can have more than one active allocation." />
      <AssetNav />
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      <Card className="grid gap-3 p-5 md:grid-cols-3">
        <form className="contents" onSubmit={create}>
          <Field label="Name"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></Field>
          <Field label="Category"><Select value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })} required><option value="">Choose</option>{(options.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <Field label="Type"><Input value={form.assetType} onChange={(event) => setForm({ ...form, assetType: event.target.value })} /></Field>
          <Field label="Brand"><Input value={form.brand} onChange={(event) => setForm({ ...form, brand: event.target.value })} /></Field>
          <Field label="Model"><Input value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} /></Field>
          <Field label="Serial number"><Input value={form.serialNumber} onChange={(event) => setForm({ ...form, serialNumber: event.target.value })} /></Field>
          <Field label="Manufacturer"><Input value={form.manufacturer} onChange={(event) => setForm({ ...form, manufacturer: event.target.value })} /></Field>
          <Field label="Purchase date"><Input type="date" value={form.purchaseDate} onChange={(event) => setForm({ ...form, purchaseDate: event.target.value })} /></Field>
          <Field label="Purchase cost"><Input type="number" min={0} value={form.purchaseCost} onChange={(event) => setForm({ ...form, purchaseCost: event.target.value })} /></Field>
          <Field label="Vendor"><Select value={form.vendorId} onChange={(event) => setForm({ ...form, vendorId: event.target.value })}><option value="">None</option>{(vendors.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <Field label="Invoice number"><Input value={form.invoiceNumber} onChange={(event) => setForm({ ...form, invoiceNumber: event.target.value })} /></Field>
          <Field label="Warranty start"><Input type="date" value={form.warrantyStart} onChange={(event) => setForm({ ...form, warrantyStart: event.target.value })} /></Field>
          <Field label="Warranty expiry"><Input type="date" value={form.warrantyExpiry} onChange={(event) => setForm({ ...form, warrantyExpiry: event.target.value })} /></Field>
          <Field label="Warranty provider"><Input value={form.warrantyProvider} onChange={(event) => setForm({ ...form, warrantyProvider: event.target.value })} /></Field>
          <Field label="Warranty reference"><Input value={form.warrantyReference} onChange={(event) => setForm({ ...form, warrantyReference: event.target.value })} /></Field>
          <Field label="Location"><Input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></Field>
          <Field label="Department"><Select value={form.departmentId} onChange={(event) => setForm({ ...form, departmentId: event.target.value })}><option value="">None</option>{departmentItems.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <Field label="Condition"><Input value={form.condition} onChange={(event) => setForm({ ...form, condition: event.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.shared} onChange={(event) => setForm({ ...form, shared: event.target.checked })} />Shared asset</label>
          <Field label="Notes"><Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field>
          <div><Button type="submit">Register asset</Button></div>
        </form>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Input aria-label="Search assets" placeholder="Search code, name, serial" value={query.q} onChange={(event) => setQuery({ ...query, q: event.target.value, page: 0 })} />
        <Select aria-label="Status" value={query.status} onChange={(event) => setQuery({ ...query, status: event.target.value, page: 0 })}><option value="">All statuses</option>{["available", "allocated", "under_maintenance", "damaged", "lost", "retired", "disposed"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</Select>
      </div>
      {list.data && list.data.items.length === 0 ? <EmptyState title="No assets" body="Register an asset after a category exists." /> : (
        <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="text-muted"><tr><th className="py-2">Asset</th><th>Category</th><th>Serial</th><th>Location</th><th>Status</th></tr></thead><tbody>{(list.data?.items ?? []).map((item) => <tr key={item.id} className="border-t border-line"><td className="py-2"><Link className="font-medium text-brand" href={`/admin/assets/${item.id}`}>{item.code}</Link><div>{item.name}</div></td><td>{item.categoryName}</td><td>{item.serialNumber || "—"}</td><td>{item.location || "—"}</td><td><StatusBadge value={item.status} /></td></tr>)}</tbody></table></div>
      )}
      <div className="flex items-center gap-2 text-sm"><Button type="button" onClick={() => setQuery({ ...query, page: Math.max(0, query.page - 1) })}>Previous</Button><span>{list.data ? `${list.data.total} assets` : ""}</span><Button type="button" onClick={() => setQuery({ ...query, page: query.page + 1 })}>Next</Button></div>
    </div>
  );
}
