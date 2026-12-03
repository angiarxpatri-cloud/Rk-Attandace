"use client";

import { useState } from "react";
import { toast } from "sonner";
import { TrainingNav } from "@/components/training-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, StatusBadge } from "@/components/ui";
import { postJson } from "@/lib/api";

export default function TrainingSettingsPage() {
  const settings = useApiData<{ reminderDays: number | null }>("/api/training/settings");
  const categories = useApiData<{ items: { id: string; name: string; status: string }[] }>("/api/training/categories");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Training" title="Training settings" description="No category, passing score, or reminder window is installed. Deadline reminders run only after a number of days is saved and you send them. There is no scheduler." />
      <TrainingNav />
      {settings.data ? <Card className="p-4 text-sm">Reminder window: {settings.data.reminderDays ?? "not set"}</Card> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Category"><Input value={name} onChange={(event) => setName(event.target.value)} /></Field>
        {message ? <p className="text-sm text-rose-600 md:col-span-2">{message}</p> : null}
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/training/categories", { name, status: "active" }); setName(""); toast("Category saved."); await categories.reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save."); } }}>Save category</Button>
          <Button type="button" onClick={async () => { await postJson("/api/training/categories/defaults", {}); toast("Standard categories checked."); await categories.reload(); }}>Add standard categories</Button>
        </div>
      </Card>
      {categories.data && categories.data.items.length === 0 ? <EmptyState title="No categories" body="Add a category before you assign one to a course." /> : <ul className="space-y-1 text-sm">{(categories.data?.items ?? []).map((item) => <li key={item.id}>{item.name} <StatusBadge value={item.status} /></li>)}</ul>}
    </div>
  );
}
