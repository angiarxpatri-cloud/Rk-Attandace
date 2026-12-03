"use client";

import { useState } from "react";
import { toast } from "sonner";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Settings = { allowReopen: boolean; requireFeedbackBeforeClose: boolean; approachMinutes: number | null; escalationRules: { kind: string; afterMinutes: number; notifyAssignee: boolean; notifyLead: boolean; notifyAdmins: boolean; active: boolean }[] };

export default function HelpdeskSettingsPage() {
  const settings = useApiData<Settings>("/api/helpdesk/settings");
  const categories = useApiData<{ items: { id: string; name: string; status: string; subcategories: string[] }[] }>("/api/helpdesk/categories");
  const [name, setName] = useState("");
  const [group, setGroup] = useState("other");
  const [subcategory, setSubcategory] = useState("");
  const [message, setMessage] = useState("");
  const current = settings.data;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="Helpdesk settings" description="Reopen and feedback-before-close start off. Standard categories are added only when you choose to add them. Escalation rules start empty." />
      <HelpdeskNav />
      {settings.error ? <p className="text-sm text-rose-600">{settings.error}</p> : null}
      {current ? (
        <Card className="space-y-3 p-4 text-sm">
          <p>Reopen after resolution: {current.allowReopen ? "allowed" : "not allowed"}</p>
          <p>Feedback required before close: {current.requireFeedbackBeforeClose ? "yes" : "no"}</p>
          <p>Approaching window: {current.approachMinutes ?? "not set"} minutes</p>
          <p>Escalation rules: {current.escalationRules.length}</p>
          <Button type="button" onClick={async () => { await api("/api/helpdesk/settings", { method: "PUT", body: JSON.stringify({ ...current, allowReopen: !current.allowReopen }) }); toast("Reopen policy saved."); await settings.reload(); }}>{current.allowReopen ? "Disallow reopen" : "Allow reopen"}</Button>
        </Card>
      ) : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Category"><Input value={name} onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Group"><Select value={group} onChange={(event) => setGroup(event.target.value)}><option value="it">IT</option><option value="hr">HR</option><option value="administration">Administration</option><option value="other">Other</option></Select></Field>
        <Field label="Subcategory"><Input value={subcategory} onChange={(event) => setSubcategory(event.target.value)} /></Field>
        {message ? <p className="text-sm text-rose-600 md:col-span-2">{message}</p> : null}
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/helpdesk/categories", { name, group, description: "", subcategories: subcategory ? [subcategory] : [], status: "active" }); setName(""); toast("Category saved."); await categories.reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save."); } }}>Save category</Button>
          <Button type="button" onClick={async () => { await postJson("/api/helpdesk/categories/defaults", {}); toast("Standard categories checked."); await categories.reload(); }}>Add standard categories</Button>
        </div>
      </Card>
      {categories.data && categories.data.items.length === 0 ? <EmptyState title="No categories" body="Add a category or the standard list before employees submit tickets." /> : <ul className="space-y-1 text-sm">{(categories.data?.items ?? []).map((item) => <li key={item.id}>{item.name} · {item.subcategories.join(", ") || "no subcategories"} <StatusBadge value={item.status} /></li>)}</ul>}
    </div>
  );
}
