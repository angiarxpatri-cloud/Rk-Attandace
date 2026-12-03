"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { postJson } from "@/lib/api";

type Item = { id: string; code: string; name: string; quantity: number; minimum: number; unit: string; location: string };
type Move = { id: string; itemName: string; move: string; quantity: number; balance: number; note: string };

export default function InventoryPage() {
  const { data, error, reload } = useApiData<{ items: Item[]; transactions: Move[] }>("/api/assets/inventory");
  const [form, setForm] = useState({ name: "", category: "", unit: "pcs", quantity: 0, minimum: 0, cost: "", vendorId: "", location: "", description: "" });
  const [move, setMove] = useState({ itemId: "", move: "inward", quantity: 1, employeeId: "", location: "", note: "" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="Inventory stock" description="Consumable stock is separate from individually tracked assets. A movement that would go below zero is rejected." />
      <AssetNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Field label="Item"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
        <Field label="Unit"><Input value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} /></Field>
        <Field label="Opening quantity"><Input type="number" min={0} value={form.quantity} onChange={(event) => setForm({ ...form, quantity: Number(event.target.value) })} /></Field>
        <Field label="Minimum"><Input type="number" min={0} value={form.minimum} onChange={(event) => setForm({ ...form, minimum: Number(event.target.value) })} /></Field>
        <Field label="Location"><Input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} /></Field>
        <div className="self-end"><Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/assets/inventory", { ...form, cost: form.cost === "" ? null : Number(form.cost) }); toast("Stock item saved."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save."); } }}>Add item</Button></div>
      </Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No stock items" body="Add cables, toner, batteries, and other consumables here." /> : (
        <ul className="space-y-2 text-sm">{(data?.items ?? []).map((item) => <li key={item.id}>{item.code} · {item.name} · {item.quantity} {item.unit} · minimum {item.minimum} · {item.location || "no location"} {item.quantity < item.minimum ? "· below minimum" : ""}</li>)}</ul>
      )}
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Field label="Item"><Select value={move.itemId} onChange={(event) => setMove({ ...move, itemId: event.target.value })}><option value="">Choose</option>{(data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Movement"><Select value={move.move} onChange={(event) => setMove({ ...move, move: event.target.value })}>{["inward", "outward", "adjustment", "transfer", "issue", "return"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="Quantity"><Input type="number" min={0} value={move.quantity} onChange={(event) => setMove({ ...move, quantity: Number(event.target.value) })} /></Field>
        <div><Button type="button" onClick={async () => { if (!move.itemId) return; await postJson(`/api/assets/inventory/${move.itemId}/move`, move); toast("Stock updated."); await reload(); }}>Record movement</Button></div>
      </Card>
      <h2 className="font-semibold">Ledger</h2>
      <ul className="space-y-1 text-sm">{(data?.transactions ?? []).map((item) => <li key={item.id}>{item.itemName} · {item.move} · {item.quantity} · balance {item.balance} · {item.note}</li>)}</ul>
    </div>
  );
}
