"use client";

import { useState } from "react";
import { toast } from "sonner";
import { HelpdeskNav } from "@/components/helpdesk-nav";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { postJson } from "@/lib/api";

export default function SlaPage() {
  const { data, error, reload } = useApiData<{ items: { id: string; name: string; priority: string; firstResponseMinutes: number; resolutionMinutes: number; mode: string; status: string }[] }>("/api/helpdesk/sla");
  const [form, setForm] = useState({ name: "", priority: "medium", firstResponseMinutes: 60, resolutionMinutes: 480, mode: "clock", workStart: "", workEnd: "", workingDays: [1, 2, 3, 4, 5], excludeHolidays: false, pauseOnPending: false, status: "active" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Helpdesk" title="SLA policies" description="No response or resolution targets are installed. A deadline is calculated only after you save an active policy for that priority. Business hours use the company time zone and the holiday calendar when you turn holiday exclusion on. Existing tickets keep the deadlines they received at creation." />
      <HelpdeskNav />
      {error ? <p className="text-sm text-rose-600">{error}</p> : null}
      <Card className="grid gap-3 p-4 md:grid-cols-2">
        <Field label="Name"><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
        <Field label="Priority"><Select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>{["low", "medium", "high", "critical"].map((item) => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field label="First response minutes"><Input type="number" min={1} value={form.firstResponseMinutes} onChange={(event) => setForm({ ...form, firstResponseMinutes: Number(event.target.value) })} /></Field>
        <Field label="Resolution minutes"><Input type="number" min={1} value={form.resolutionMinutes} onChange={(event) => setForm({ ...form, resolutionMinutes: Number(event.target.value) })} /></Field>
        <Field label="Mode"><Select value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value })}><option value="clock">Clock hours</option><option value="business">Business hours</option></Select></Field>
        <Field label="Work start"><Input value={form.workStart} placeholder="09:00" onChange={(event) => setForm({ ...form, workStart: event.target.value })} /></Field>
        <Field label="Work end"><Input value={form.workEnd} placeholder="18:00" onChange={(event) => setForm({ ...form, workEnd: event.target.value })} /></Field>
        <div><Button type="button" onClick={async () => { setMessage(""); try { await postJson("/api/helpdesk/sla", form); toast("SLA saved."); await reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save."); } }}>Save policy</Button></div>
      </Card>
      {message ? <p className="text-sm text-rose-600">{message}</p> : null}
      {data && data.items.length === 0 ? <EmptyState title="No SLA policies" body="Tickets stay without a deadline until a policy is saved." /> : <ul className="space-y-1 text-sm">{(data?.items ?? []).map((item) => <li key={item.id}>{item.name} · {item.priority} · first {item.firstResponseMinutes} min · resolve {item.resolutionMinutes} min · {item.mode} · {item.status}</li>)}</ul>}
    </div>
  );
}
