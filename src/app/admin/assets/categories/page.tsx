"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AssetNav } from "@/components/asset-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, StatusBadge } from "@/components/ui";
import { postJson } from "@/lib/api";

export default function CategoriesPage() {
  const { data, error, reload } = useApiData<{ items: { id: string; name: string; description: string; status: string }[] }>("/api/assets/categories");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Assets" title="Categories" description="Standard categories are added only when you choose to add them. Existing names are left unchanged." />
      <AssetNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      <div className="flex flex-wrap gap-2"><Button type="button" onClick={async () => { await postJson("/api/assets/categories/defaults", {}); toast("Standard categories checked."); await reload(); }}>Add standard categories</Button></div>
      <Card className="grid gap-3 p-4 md:grid-cols-3">
        <Field label="Name"><Input value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Description"><Input value={description} onChange={(event) => setDescription(event.target.value)} /></Field>
        <div className="self-end"><Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/assets/categories", { name, description, status: "active" }); setName(""); setDescription(""); toast("Category saved."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save."); } }}>Save category</Button></div>
      </Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No categories" body="Add a category or the standard list before registering assets." /> : <ul className="space-y-2 text-sm">{(data?.items ?? []).map((item) => <li key={item.id} className="flex items-center gap-2">{item.name} · {item.description} <StatusBadge value={item.status} /></li>)}</ul>}
    </div>
  );
}
