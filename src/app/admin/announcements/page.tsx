"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { patchJson, postJson } from "@/lib/api";
import { formatCompanyDateTime } from "@/lib/time";
import type { Announcement, Department } from "@/types";

export default function AnnouncementsPage() {
  const { data, error, loading, reload } = useApiData<{ items: Announcement[] }>("/api/announcements");
  const org = useApiData<{ departments: Department[] }>("/api/org");
  const settings = useApiData<{ settings: { timezone: string } }>("/api/settings");
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Communication" title="Announcements" description="Published notes reach employee notifications immediately." actions={<Button onClick={() => setOpen(true)}>New announcement</Button>} />
      <div className="grid gap-4">
        {loading ? <p className="text-sm text-muted">Loading…</p> : error ? <Card><EmptyState title="Unavailable" body={error} /></Card> : (data?.items.length ?? 0) === 0 ? <Card><EmptyState title="No announcements" body="Share a shift change, safety note, or holiday from here." /></Card> : data?.items.map((item) => (
          <Card key={item.id} className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wide text-blue-600">{item.pinned ? "Pinned · " : ""}{item.audience === "all" ? "Everyone" : "Department"}</p>
                <h2 className="mt-1 text-lg font-semibold">{item.title}</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{item.body}</p>
                <p className="mt-3 text-xs text-muted">{item.authorName} · {formatCompanyDateTime(item.createdAt, settings.data?.settings.timezone || "Asia/Kolkata")}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={async () => { await patchJson(`/api/announcements/${item.id}`, { active: !item.active }); toast.success(item.active ? "Hidden" : "Restored"); await reload(); }}>{item.active ? "Hide" : "Restore"}</Button>
            </div>
          </Card>
        ))}
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title="Publish announcement">
        <form className="space-y-3" onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await postJson("/api/announcements", { title: form.get("title"), body: form.get("body"), audience: form.get("audience"), departmentId: form.get("departmentId") || "", pinned: form.get("pinned") === "on" });
          toast.success("Announcement published");
          setOpen(false);
          await reload();
        }}>
          <Field label="Title"><Input name="title" required /></Field>
          <Field label="Message"><Textarea name="body" required /></Field>
          <Field label="Audience"><Select name="audience" defaultValue="all"><option value="all">Everyone</option><option value="department">One department</option></Select></Field>
          <Field label="Department"><Select name="departmentId"><option value="">—</option>{org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="pinned" /> Pin to the top</label>
          <Button type="submit">Publish</Button>
        </form>
      </Dialog>
    </div>
  );
}
