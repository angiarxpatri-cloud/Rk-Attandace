"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, Dialog, EmptyState, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { api, patchJson, postJson } from "@/lib/api";
import { formatCompanyDateTime } from "@/lib/time";
import type { Announcement, Department, Employee } from "@/types";

const CATEGORIES = [
  ["general", "General notice"],
  ["hr", "HR update"],
  ["holiday", "Holiday announcement"],
  ["policy", "Policy update"],
  ["important", "Important notice"],
  ["it", "IT maintenance"],
  ["training", "Training and events"],
] as const;

export default function AnnouncementsPage() {
  const { data, error, loading, reload } = useApiData<{ items: Announcement[] }>("/api/announcements");
  const org = useApiData<{ departments: Department[] }>("/api/org");
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=active");
  const settings = useApiData<{ settings: { timezone: string } }>("/api/settings");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState<Announcement | null>(null);
  const [audience, setAudience] = useState("all");
  const [saving, setSaving] = useState(false);
  const zone = settings.data?.settings.timezone || "Asia/Kolkata";
  const items = (data?.items ?? []).filter((item) => {
    if (status && item.status !== status) return false;
    const needle = query.trim().toLowerCase();
    return !needle || `${item.title} ${item.body}`.toLowerCase().includes(needle);
  });

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Communication" title="Announcements" description="Drafts stay private. A scheduled note is published by the server, and only the chosen audience can read it." actions={<Button onClick={() => { setEditing(null); setAudience("all"); setOpen(true); }}>New announcement</Button>} />
      <Card className="grid gap-3 p-4 sm:grid-cols-2">
        <Field label="Search"><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title or message" /></Field>
        <Field label="Status"><Select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All</option><option value="draft">Draft</option><option value="scheduled">Scheduled</option><option value="published">Published</option><option value="archived">Archived</option></Select></Field>
      </Card>
      <div className="grid gap-4">
        {loading ? <p className="text-sm text-muted">Loading…</p> : error ? <Card><EmptyState title="Unavailable" body={error} /></Card> : items.length === 0 ? <Card><EmptyState title="No announcements" body="Share a holiday, policy, or operations note from here." /></Card> : items.map((item) => (
          <Card key={item.id} className="p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs uppercase tracking-wide text-brand">{item.pinned ? "Pinned · " : ""}{item.priority} · {item.status}</p>
                <h2 className="mt-1 text-lg font-semibold">{item.title}</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{item.body}</p>
                <p className="mt-3 text-xs text-muted">{item.authorName} · {formatCompanyDateTime(item.createdAt, zone)}{item.publishAt ? ` · Publishes ${item.publishAt.replace("T", " ")}` : ""}{item.expiresAt ? ` · Expires ${item.expiresAt}` : ""}</p>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => { setEditing(item); setAudience(item.audience); setOpen(true); }}>Edit</Button>
                <Button variant="secondary" size="sm" disabled={saving} onClick={async () => {
                  if (saving) return;
                  setSaving(true);
                  try {
                    await patchJson(`/api/announcements/${item.id}`, { status: item.status === "published" ? "archived" : "published" });
                    toast.success(item.status === "published" ? "Archived" : "Published");
                    await reload();
                  } catch (caught) {
                    toast.error(caught instanceof Error ? caught.message : "Could not update the announcement.");
                  } finally {
                    setSaving(false);
                  }
                }}>{item.status === "published" ? "Archive" : "Publish"}</Button>
                <Button variant="ghost" size="sm" onClick={() => setRemoving(item)}>Delete</Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
      <Dialog open={open} onClose={() => { setOpen(false); setEditing(null); }} title={editing ? "Edit announcement" : "Announcement"} wide>
        <form key={editing?.id ?? "new"} className="grid gap-3 sm:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          if (saving) return;
          const form = new FormData(event.currentTarget);
          const nextStatus = String(form.get("status") || "published");
          const selectedAudience = String(form.get("audience") || "all");
          const payload = {
              title: form.get("title"),
              body: form.get("body"),
              audience: selectedAudience,
              departmentId: selectedAudience === "department" ? form.get("departmentId") || "" : "",
              employeeIds: selectedAudience === "employees" ? form.getAll("employeeIds") : [],
              pinned: form.get("pinned") === "on",
              category: form.get("category"),
              priority: form.get("priority"),
              status: nextStatus,
              publishAt: form.get("publishAt") || "",
              expiresAt: form.get("expiresAt") || "",
          };
          setSaving(true);
          try {
            if (editing) {
              await patchJson(`/api/announcements/${editing.id}`, payload);
              toast.success("Announcement updated");
              setOpen(false);
              setEditing(null);
              await reload();
              return;
            }
            const created = await postJson<{ id: string }>("/api/announcements", {
              ...payload,
            });
            const cover = form.get("cover");
            const attachment = form.get("attachment");
            for (const [kind, file] of [["cover", cover], ["attachment", attachment]] as const) {
              if (!(file instanceof File) || file.size === 0) continue;
              const body = new FormData();
              body.set("kind", kind);
              body.set("file", file);
              try {
                await api(`/api/announcements/${created.id}/file`, { method: "POST", body });
              } catch (caught) {
                toast.error(caught instanceof Error ? caught.message : "The announcement was saved, but the file was not stored.");
              }
            }
            toast.success(nextStatus === "draft" ? "Draft saved" : nextStatus === "scheduled" ? "Announcement scheduled" : "Announcement published");
            setOpen(false);
            setAudience("all");
            await reload();
          } catch (caught) {
            toast.error(caught instanceof Error ? caught.message : "Could not save the announcement.");
          } finally {
            setSaving(false);
          }
        }}>
          <Field label="Title"><Input name="title" defaultValue={editing?.title} required /></Field>
          <Field label="Category"><Select name="category" defaultValue={editing?.category || "general"}>{CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field>
          <div className="sm:col-span-2"><Field label="Message"><Textarea name="body" defaultValue={editing?.body} required /></Field></div>
          <Field label="Priority"><Select name="priority" defaultValue={editing?.priority || "normal"}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></Select></Field>
          <Field label="Status"><Select name="status" defaultValue={editing?.status || "published"}><option value="draft">Draft</option><option value="scheduled">Scheduled</option><option value="published">Publish now</option>{editing ? <option value="archived">Archived</option> : null}</Select></Field>
          <Field label="Audience"><Select name="audience" value={audience} onChange={(event) => setAudience(event.target.value)}><option value="all">All employees</option><option value="department">One department</option><option value="employees">Selected employees</option></Select></Field>
          {audience === "department" ? <Field label="Department"><Select name="departmentId" defaultValue={editing?.departmentId || ""} required><option value="">—</option>{org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field> : null}
          <Field label="Publish at" hint="Required for a scheduled announcement. Use the company timezone."><Input name="publishAt" type="datetime-local" defaultValue={editing?.publishAt?.slice(0, 16)} /></Field>
          <Field label="Expiry date"><Input name="expiresAt" type="date" defaultValue={editing?.expiresAt} /></Field>
          {audience === "employees" ? <div className="max-h-36 space-y-1 overflow-auto sm:col-span-2">{people.data?.items.map((person) => <label key={person.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="employeeIds" value={person.id} defaultChecked={editing?.employeeIds.includes(person.id)} />{person.fullName}</label>)}</div> : null}
          <Field label="Cover image"><Input name="cover" type="file" accept="image/png,image/jpeg,image/webp" /></Field>
          <Field label="Attachment"><Input name="attachment" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="pinned" defaultChecked={editing?.pinned} /> Pin to the top</label>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </form>
      </Dialog>
      <Dialog open={Boolean(removing)} onClose={() => setRemoving(null)} title="Delete announcement" description="Employees will no longer see it. This cannot be undone.">
        <Button disabled={saving} onClick={async () => {
          if (!removing || saving) return;
          setSaving(true);
          try {
            await api(`/api/announcements/${removing.id}`, { method: "DELETE" });
            toast.success("Announcement deleted");
            setRemoving(null);
            await reload();
          } catch (caught) {
            toast.error(caught instanceof Error ? caught.message : "Could not delete the announcement.");
          } finally {
            setSaving(false);
          }
        }}>{saving ? "Deleting…" : "Delete"}</Button>
      </Dialog>
    </div>
  );
}
