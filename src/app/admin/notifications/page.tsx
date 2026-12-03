"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";
import { formatCompanyDateTime } from "@/lib/time";
import type { AppNotification, Department, Employee } from "@/types";

export default function AdminNotificationsPage() {
  const [type, setType] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [query, setQuery] = useState("");
  const notes = useApiData<{ items: AppNotification[] }>(`/api/notifications?scope=admin&type=${type}&employeeId=${employeeId}&q=${encodeURIComponent(query)}`);
  const people = useApiData<{ items: Employee[] }>("/api/employees?status=active");
  const org = useApiData<{ departments: Department[] }>("/api/org");
  const settings = useApiData<{ settings: { timezone: string } }>("/api/settings");
  const zone = settings.data?.settings.timezone || "Asia/Kolkata";
  const sending = useRef(false);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Communication" title="Notifications" description="Messages are delivered once per send. Employees only see their own." />
      <Card className="p-5">
        <form className="grid gap-3 md:grid-cols-2" onSubmit={async (event) => {
          event.preventDefault();
          if (sending.current) return;
          sending.current = true;
          const form = new FormData(event.currentTarget);
          try {
            const result = await postJson<{ count: number }>("/api/notifications", {
              title: form.get("title"),
              body: form.get("body"),
              everyone: form.get("everyone") === "on",
              departmentId: form.get("departmentId") || "",
              employeeIds: form.getAll("employeeIds"),
            });
            toast.success(`Sent to ${result.count} people`);
            await notes.reload();
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "Could not send the notification.");
          } finally {
            sending.current = false;
          }
        }}>
          <Field label="Title"><Input name="title" required /></Field>
          <Field label="Department"><Select name="departmentId" defaultValue=""><option value="">No department</option>{org.data?.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
          <div className="md:col-span-2"><Field label="Message"><Textarea name="body" required /></Field></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="everyone" /> All active employees</label>
          <div className="max-h-36 space-y-1 overflow-auto md:col-span-2">
            {people.data?.items.map((person) => <label key={person.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="employeeIds" value={person.id} />{person.fullName}</label>)}
          </div>
          <Button type="submit">Send</Button>
        </form>
      </Card>
      <Card className="grid gap-3 p-4 sm:grid-cols-2">
        <Field label="Search"><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Title or message" /></Field>
        <Field label="Type"><Select value={type} onChange={(event) => setType(event.target.value)}><option value="">All</option><option value="attendance">Attendance</option><option value="late">Late arrival</option><option value="leave">Leave</option><option value="shift">Shift</option><option value="holiday">Holiday</option><option value="payroll">Payroll</option><option value="announcement">Announcement</option><option value="employee">Employee update</option><option value="message">Message</option></Select></Field>
        <Field label="Employee"><Select value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}><option value="">All</option>{people.data?.items.map((person) => <option key={person.id} value={person.id}>{person.fullName}</option>)}</Select></Field>
      </Card>
      <Card>
        {notes.loading ? <p className="p-6 text-sm text-muted">Loading…</p> : notes.error ? <EmptyState title="Unavailable" body={notes.error} /> : (notes.data?.items.length ?? 0) === 0 ? <EmptyState title="No notifications" body="Sent messages and system alerts will appear here." /> : (
          <div className="divide-y divide-line">
            {notes.data?.items.map((item) => (
              <div key={item.id} className="px-5 py-4">
                <p className="font-medium">{item.title}</p>
                <p className="text-sm text-muted">{item.body}</p>
                <p className="mt-1 text-xs text-muted">{item.type} · {item.read ? "Read" : "Unread"} · {formatCompanyDateTime(item.createdAt, zone)}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
