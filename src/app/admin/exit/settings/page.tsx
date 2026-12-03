"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ExitNav } from "@/components/exit-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge } from "@/components/ui";
import { api, postJson } from "@/lib/api";

type Settings = { route: string; standardNoticeDays: number | null; departmentNotice: { departmentId: string; days: number }[]; reminderDays: number | null; questions: string[] };

export default function ExitSettingsPage() {
  const settings = useApiData<Settings>("/api/exit/settings");
  const reasons = useApiData<{ items: { id: string; name: string; status: string }[] }>("/api/exit/reasons");
  const templates = useApiData<{ items: { id: string; name: string; items: string[] }[] }>("/api/exit/templates");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const current = settings.data;
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Exit" title="Exit settings" description="No approval route, notice period, reason, clearance list, or interview question is installed. A resignation cannot be submitted until a route is saved." />
      <ExitNav />
      {current ? <PolicyForm key={`${current.route}-${current.standardNoticeDays}-${current.reminderDays}`} current={current} onSaved={settings.reload} /> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Reason"><Input value={name} onChange={(event) => setName(event.target.value)} /></Field>
        {message ? <p className="text-sm text-rose-600 md:col-span-2">{message}</p> : null}
        <div className="flex flex-wrap gap-2 md:col-span-2">
          <Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/exit/reasons", { name, status: "active" }); setName(""); toast("Reason saved."); await reasons.reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save."); } }}>Save reason</Button>
          <Button type="button" onClick={async () => { await postJson("/api/exit/reasons/defaults", {}); toast("Suggested reasons checked."); await reasons.reload(); }}>Add suggested reasons</Button>
          <Button type="button" onClick={async () => { await postJson("/api/exit/questions/defaults", {}); toast("Suggested questions checked."); await settings.reload(); }}>Add suggested questions</Button>
          <Button type="button" onClick={async () => { await postJson("/api/exit/templates/defaults", {}); toast("Suggested clearance groups checked. Nothing was marked complete."); await templates.reload(); }}>Add suggested clearance</Button>
        </div>
      </Card>
      {reasons.data && reasons.data.items.length === 0 ? <EmptyState title="No reasons" body="Add a reason before an employee can draft a resignation." /> : <ul className="space-y-1 text-sm">{(reasons.data?.items ?? []).map((item) => <li key={item.id}>{item.name} <StatusBadge value={item.status} /></li>)}</ul>}
      <h2 className="font-semibold">Clearance templates</h2>
      {(templates.data?.items ?? []).length === 0 ? <p className="text-sm text-muted">No clearance groups yet.</p> : (templates.data?.items ?? []).map((item) => <p key={item.id} className="text-sm">{item.name}: {item.items.join(", ") || "no items"}</p>)}
    </div>
  );
}

function PolicyForm({ current, onSaved }: { current: Settings; onSaved: () => Promise<unknown> }) {
  const org = useApiData<{ departments: { id: string; name: string }[] }>("/api/org");
  const [form, setForm] = useState({
    route: current.route,
    standardNoticeDays: current.standardNoticeDays === null ? "" : String(current.standardNoticeDays),
    reminderDays: current.reminderDays === null ? "" : String(current.reminderDays),
    departmentNotice: current.departmentNotice,
  });
  const [error, setError] = useState("");
  return (
    <Card className="grid gap-3 p-4 md:grid-cols-2">
      <p className="text-sm md:col-span-2">Route: {current.route || "not saved"}. Standard notice: {current.standardNoticeDays ?? "not set"}. Reminder: {current.reminderDays ?? "not set"}. Questions: {current.questions.length}.</p>
      <Field label="Approval route" hint="Leave this empty until HR chooses one. An empty route blocks submission."><Select value={form.route} onChange={(event) => setForm({ ...form, route: event.target.value })}><option value="">Not saved</option><option value="hr">HR only</option><option value="manager_then_hr">Reporting manager, then HR</option></Select></Field>
      <Field label="Standard notice days" hint="Leave blank when no company notice period is configured."><Input value={form.standardNoticeDays} onChange={(event) => setForm({ ...form, standardNoticeDays: event.target.value })} inputMode="numeric" /></Field>
      <Field label="Reminder days" hint="Leave blank until a reminder window is chosen. There is no scheduler."><Input value={form.reminderDays} onChange={(event) => setForm({ ...form, reminderDays: event.target.value })} inputMode="numeric" /></Field>
      <Field label="Department notice"><Select value="" onChange={(event) => { if (event.target.value) setForm({ ...form, departmentNotice: [...form.departmentNotice, { departmentId: event.target.value, days: 0 }] }); }}><option value="">Add a department override</option>{(org.data?.departments ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
      {form.departmentNotice.map((row, index) => <Field key={`${row.departmentId}-${index}`} label="Override days"><Input value={String(row.days)} onChange={(event) => setForm({ ...form, departmentNotice: form.departmentNotice.map((item, itemIndex) => itemIndex === index ? { ...item, days: Number(event.target.value || 0) } : item) })} /></Field>)}
      {error ? <p className="text-sm text-rose-600 md:col-span-2">{error}</p> : null}
      <Button type="button" onClick={async () => {
        setError("");
        const standard = form.standardNoticeDays.trim() === "" ? null : Number(form.standardNoticeDays);
        const reminder = form.reminderDays.trim() === "" ? null : Number(form.reminderDays);
        if ((standard !== null && !Number.isInteger(standard)) || (reminder !== null && !Number.isInteger(reminder))) { setError("Notice and reminder days must be whole numbers, or blank."); return; }
        try {
          await api("/api/exit/settings", { method: "PUT", body: JSON.stringify({ route: form.route, standardNoticeDays: standard, departmentNotice: form.departmentNotice, reminderDays: reminder, questions: current.questions }) });
          toast("Exit settings saved.");
          await onSaved();
        } catch (err) { setError(err instanceof Error ? err.message : "Could not save settings."); }
      }}>Save policy</Button>
    </Card>
  );
}
