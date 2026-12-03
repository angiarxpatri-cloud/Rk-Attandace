"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useApiData } from "@/components/use-api";
import { Button, Card, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";
import { postJson } from "@/lib/api";

type Row = { id: string; code: string; status: string; proposedLastWorkingDay: string; approvedLastWorkingDay: string; noticeDays: number | null; noticeRemaining: number | null; reasonName: string };

export default function EmployeeExitPage() {
  const mine = useApiData<{ items: Row[]; assigned: Row[]; noticeConfigured: boolean }>("/api/exit/mine");
  const reasons = useApiData<{ items: { id: string; name: string }[] }>("/api/exit/reasons");
  const requestId = useRef(crypto.randomUUID());
  const [form, setForm] = useState({ reasonId: "", explanation: "", proposedLastWorkingDay: "", remarks: "" });
  const [message, setMessage] = useState("");
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Exit" title="Resignation" description="Your profile fills the employee details. Saving a draft does not deactivate your account. A request can be submitted only after HR saves an approval route. You cannot approve your own resignation." />
      {mine.data ? <p className="text-sm text-muted">{mine.data.noticeConfigured ? "A notice period is configured and will be applied to the proposed date." : "No notice period is configured. Your proposed last working day is stored as requested."}</p> : null}
      {mine.error ? <p className="text-sm text-rose-600">{mine.error}</p> : null}
      <Card className="grid gap-3 p-4">
        <Field label="Reason"><Select value={form.reasonId} onChange={(event) => setForm({ ...form, reasonId: event.target.value })}><option value="">Choose</option>{(reasons.data?.items ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field label="Proposed last working day"><Input type="date" value={form.proposedLastWorkingDay} onChange={(event) => setForm({ ...form, proposedLastWorkingDay: event.target.value })} /></Field>
        <Field label="Explanation"><Textarea value={form.explanation} onChange={(event) => setForm({ ...form, explanation: event.target.value })} /></Field>
        <Field label="Remarks"><Textarea value={form.remarks} onChange={(event) => setForm({ ...form, remarks: event.target.value })} /></Field>
        {message ? <p className="text-sm text-rose-600">{message}</p> : null}
        <Button type="button" onClick={async () => { setMessage(""); try { const saved = await postJson<{ code: string }>("/api/exit/requests", { ...form, clientRequestId: requestId.current }); toast(`Draft ${saved.code} saved. Your login is unchanged.`); requestId.current = crypto.randomUUID(); await mine.reload(); } catch (err) { setMessage(err instanceof Error ? err.message : "Could not save the draft."); } }}>Save draft</Button>
      </Card>
      <h2 className="font-semibold">My requests</h2>
      {mine.data && mine.data.items.length === 0 ? <EmptyState title="No resignation" body="A saved draft appears here." /> : <ul className="space-y-2 text-sm">{(mine.data?.items ?? []).map((item) => <li key={item.id}><Link className="text-brand" href={`/employee/exit/${item.id}`}>{item.code}</Link> · {item.reasonName} · proposed {item.proposedLastWorkingDay} · approved {item.approvedLastWorkingDay || "—"} · notice {item.noticeDays === null ? "not set" : `${item.noticeDays} days`} · remaining {item.noticeRemaining ?? "—"} <StatusBadge value={item.status} /></li>)}</ul>}
      <h2 className="font-semibold">Waiting for my review</h2>
      {(mine.data?.assigned ?? []).length === 0 ? <p className="text-sm text-muted">Requests appear here when you are the reporting manager.</p> : (mine.data?.assigned ?? []).map((item) => <p key={item.id} className="text-sm"><Link className="text-brand" href={`/employee/exit/${item.id}`}>{item.code}</Link> · {item.proposedLastWorkingDay}</p>)}
    </div>
  );
}
