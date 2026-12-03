"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { api, patchJson } from "@/lib/api";
import { formatCompanyDateTime } from "@/lib/time";
import { internalPath } from "@/lib/utils";
import type { AppNotification } from "@/types";

export default function NotificationsPage() {
  const router = useRouter();
  const [type, setType] = useState("");
  const [read, setRead] = useState("");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const notes = useApiData<{ items: AppNotification[]; unread: number; total: number; pageSize: number }>(`/api/notifications?type=${type}&read=${read}&q=${encodeURIComponent(query)}&from=${from}&to=${to}&page=${page}`);
  const settings = useApiData<{ settings: { timezone: string } }>("/api/settings");
  const zone = settings.data?.settings.timezone || "Asia/Kolkata";

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Updates" title="Notifications" description={`${notes.data?.unread ?? 0} unread. Leave decisions, attendance corrections, and company updates appear here.`} actions={<Button variant="secondary" onClick={async () => {
        try {
          await patchJson("/api/notifications", { all: true });
          await notes.reload();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Could not mark notifications as read.");
        }
      }}>Mark all read</Button>} />
      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Search"><Input value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} placeholder="Title or message" /></Field>
        <Field label="Type"><Select value={type} onChange={(event) => { setType(event.target.value); setPage(0); }}><option value="">All</option><option value="attendance">Attendance</option><option value="late">Late arrival</option><option value="leave">Leave</option><option value="shift">Shift</option><option value="holiday">Holiday</option><option value="payroll">Payroll</option><option value="announcement">Announcement</option><option value="employee">Employee update</option><option value="message">Message</option></Select></Field>
        <Field label="Status"><Select value={read} onChange={(event) => { setRead(event.target.value); setPage(0); }}><option value="">All</option><option value="unread">Unread</option><option value="read">Read</option></Select></Field>
        <Field label="From"><Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(0); }} /></Field>
        <Field label="To"><Input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(0); }} /></Field>
      </Card>
      <Card>
        {notes.loading ? <p className="p-6 text-sm text-muted">Loading notifications…</p> : notes.error ? <EmptyState title="Unavailable" body={notes.error} /> : (notes.data?.items.length ?? 0) === 0 ? <EmptyState title="No notifications" body="Punches, leave decisions, and announcements will land here." /> : (
          <div className="divide-y divide-line">
            {notes.data?.items.map((item) => (
              <div key={item.id} className="flex items-start justify-between gap-3 px-5 py-4">
                <button className="min-w-0 flex-1 text-left" onClick={async () => {
                  try {
                    await patchJson("/api/notifications", { ids: [item.id] });
                    const href = internalPath(item.href);
                    if (href.startsWith("/employee/")) router.push(href);
                    else await notes.reload();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Could not open this notification.");
                  }
                }}>
                  <p className={item.read ? "text-muted" : "font-medium"}>{item.title}</p>
                  <p className="text-sm text-muted">{item.body}</p>
                  <p className="mt-1 text-xs text-muted">{formatCompanyDateTime(item.createdAt, zone)}</p>
                </button>
                <button className="shrink-0 text-xs font-medium text-brand" onClick={async () => {
                  try {
                    await api(`/api/notifications?id=${item.id}`, { method: "DELETE" });
                    await notes.reload();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "Could not delete this notification.");
                  }
                }}>Delete</button>
              </div>
            ))}
          </div>
        )}
        {(notes.data?.total ?? 0) > (notes.data?.pageSize ?? 20) ? <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm"><Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage((current) => Math.max(0, current - 1))}>Previous</Button><span className="text-muted">{page + 1}</span><Button size="sm" variant="secondary" disabled={(page + 1) * (notes.data?.pageSize ?? 20) >= (notes.data?.total ?? 0)} onClick={() => setPage((current) => current + 1)}>Next</Button></div> : null}
      </Card>
    </div>
  );
}
